import { z } from 'zod'
import { newId, type Attachment, type Project, type StudioDb, type Substance } from '@/lib/db/db'

export const BACKUP_FORMAT = 'chemilva-studio-backup'
export const BACKUP_VERSION = 2
export const MAX_BACKUP_BYTES = 50 * 1024 * 1024

export type BackupErrorCode =
  | 'tooLarge'
  | 'notJson'
  | 'notBackup'
  | 'futureVersion'
  | 'invalid'
  | 'integrity'
  | 'quota'
  | 'unknown'

export class BackupError extends Error {
  readonly code: BackupErrorCode
  constructor(code: BackupErrorCode) {
    super(code)
    this.code = code
  }
}

const id = z.string().min(1).max(200)
const hash = z.string().regex(/^[0-9a-f]{64}$/)
const size = z.number().int().nonnegative()

const projectSchema = z.strictObject({
  id,
  name: z.string().min(1).max(100),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
})
const settingSchema = z.strictObject({ key: z.string(), value: z.string() })
const attachmentSchema = z.strictObject({
  id,
  projectId: id,
  name: z.string(),
  mimeType: z.string(),
  size,
  sha256: hash,
  dataBase64: z.string(),
})
const substanceSchema = z.strictObject({
  id,
  projectId: id,
  cas: z.string().min(1).max(20),
  name: z.string().min(1).max(300),
  inputText: z.string().max(300),
  createdAt: z.iso.datetime(),
})

const recordsV1 = {
  projects: z.array(projectSchema),
  settings: z.array(settingSchema),
  attachments: z.array(attachmentSchema),
}
const manifestV1 = {
  projects: size,
  settings: size,
  attachments: z.array(z.strictObject({ id, name: z.string(), size, sha256: hash })),
}
const envelope = {
  format: z.literal(BACKUP_FORMAT),
  createdAt: z.iso.datetime(),
  appVersion: z.string(),
  integrity: z.strictObject({ algorithm: z.literal('SHA-256'), digest: hash }),
}

/** Format 1 was written by 0.1.0, before substances existed. */
const backupV1 = z.strictObject({
  ...envelope,
  formatVersion: z.literal(1),
  records: z.strictObject(recordsV1),
  manifest: z.strictObject(manifestV1),
})
const backupV2 = z.strictObject({
  ...envelope,
  formatVersion: z.literal(BACKUP_VERSION),
  records: z.strictObject({ ...recordsV1, substances: z.array(substanceSchema) }),
  manifest: z.strictObject({ ...manifestV1, substances: size }),
})

export type Backup = z.infer<typeof backupV2>

function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`
  if (value !== null && typeof value === 'object') {
    const entries = Object.entries(value)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`)
    return `{${entries.join(',')}}`
  }
  return JSON.stringify(value)
}

export async function sha256(data: BufferSource): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', data)
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('')
}

function toBase64(buffer: ArrayBuffer): string {
  let binary = ''
  for (const byte of new Uint8Array(buffer)) binary += String.fromCharCode(byte)
  return btoa(binary)
}

function fromBase64(text: string): ArrayBuffer {
  const binary = atob(text)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i)
  return bytes.buffer
}

export function digestOf(backup: Omit<Backup, 'integrity'>): Promise<string> {
  return sha256(new TextEncoder().encode(canonical(backup)))
}

export async function exportBackup(db: StudioDb, appVersion: string): Promise<Backup> {
  // One read transaction, so the backup is a consistent snapshot.
  const [projects, settings, attachments, substances] = await db.transaction(
    'r',
    [db.projects, db.settings, db.attachments, db.substances],
    () =>
      Promise.all([db.projects.toArray(), db.settings.toArray(), db.attachments.toArray(), db.substances.toArray()]),
  )
  const body: Omit<Backup, 'integrity'> = {
    format: BACKUP_FORMAT,
    formatVersion: BACKUP_VERSION,
    createdAt: new Date().toISOString(),
    appVersion,
    records: {
      projects,
      settings,
      substances,
      attachments: attachments.map(({ data, ...meta }) => ({ ...meta, dataBase64: toBase64(data) })),
    },
    manifest: {
      projects: projects.length,
      settings: settings.length,
      substances: substances.length,
      attachments: attachments.map(({ id, name, size, sha256 }) => ({ id, name, size, sha256 })),
    },
  }
  return { ...body, integrity: { algorithm: 'SHA-256', digest: await digestOf(body) } }
}

/** Checks a backup file completely. Nothing is written. */
export async function parseBackup(text: string): Promise<Backup> {
  if (text.length > MAX_BACKUP_BYTES) throw new BackupError('tooLarge')
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    throw new BackupError('notJson')
  }
  const head = z.looseObject({ format: z.literal(BACKUP_FORMAT), formatVersion: z.number().int() }).safeParse(raw)
  if (!head.success) throw new BackupError('notBackup')
  if (head.data.formatVersion > BACKUP_VERSION) throw new BackupError('futureVersion')

  const parsed = (head.data.formatVersion === 1 ? backupV1 : backupV2).safeParse(raw)
  if (!parsed.success) throw new BackupError('invalid')
  const { integrity, ...body } = parsed.data
  // The digest covers the file as written, so it is checked before any upgrade.
  if ((await digestOf(body as Omit<Backup, 'integrity'>)) !== integrity.digest) throw new BackupError('integrity')
  const backup: Backup =
    parsed.data.formatVersion === 1
      ? {
          ...parsed.data,
          formatVersion: BACKUP_VERSION,
          records: { ...parsed.data.records, substances: [] },
          manifest: { ...parsed.data.manifest, substances: 0 },
        }
      : parsed.data

  const { projects, settings, attachments, substances } = backup.records
  const projectIds = new Set(projects.map((p) => p.id))
  const listed = new Map(backup.manifest.attachments.map((a) => [a.id, a]))
  if (
    projectIds.size !== projects.length ||
    backup.manifest.projects !== projects.length ||
    backup.manifest.settings !== settings.length ||
    listed.size !== attachments.length ||
    new Set(attachments.map((a) => a.id)).size !== attachments.length ||
    attachments.some((a) => !projectIds.has(a.projectId)) ||
    backup.manifest.substances !== substances.length ||
    substances.some((sub) => !projectIds.has(sub.projectId)) ||
    new Set(substances.map((sub) => sub.id)).size !== substances.length ||
    new Set(substances.map((sub) => `${sub.projectId} ${sub.cas}`)).size !== substances.length
  ) {
    throw new BackupError('invalid')
  }
  for (const attachment of attachments) {
    const entry = listed.get(attachment.id)
    let data: ArrayBuffer
    try {
      data = fromBase64(attachment.dataBase64)
    } catch {
      throw new BackupError('integrity')
    }
    if (
      !entry ||
      entry.sha256 !== attachment.sha256 ||
      entry.size !== attachment.size ||
      data.byteLength !== attachment.size ||
      (await sha256(data)) !== attachment.sha256
    ) {
      throw new BackupError('integrity')
    }
  }
  return backup
}

function isQuotaError(error: unknown, depth = 0): boolean {
  if (typeof error !== 'object' || error === null || depth > 4) return false
  const e = error as { name?: unknown; inner?: unknown; failures?: unknown[] }
  return (
    e.name === 'QuotaExceededError' ||
    isQuotaError(e.inner, depth + 1) ||
    (e.failures?.some((failure) => isQuotaError(failure, depth + 1)) ?? false)
  )
}

/** Adds every project in a checked backup under new IDs, all or nothing. */
export async function restoreBackup(db: StudioDb, backup: Backup): Promise<number> {
  const ids = new Map(backup.records.projects.map((p) => [p.id, newId('prj')]))
  const projects: Project[] = backup.records.projects.map((p) => ({ ...p, id: ids.get(p.id)! }))
  const attachments: Attachment[] = backup.records.attachments.map(({ dataBase64, ...meta }) => ({
    ...meta,
    id: newId('att'),
    projectId: ids.get(meta.projectId)!,
    data: fromBase64(dataBase64),
  }))
  const substances: Substance[] = backup.records.substances.map((substance) => ({
    ...substance,
    id: newId('sub'),
    projectId: ids.get(substance.projectId)!,
  }))
  try {
    await db.transaction('rw', db.projects, db.attachments, db.substances, async () => {
      await db.projects.bulkAdd(projects)
      await db.attachments.bulkAdd(attachments)
      await db.substances.bulkAdd(substances)
    })
  } catch (error) {
    throw new BackupError(isQuotaError(error) ? 'quota' : 'unknown')
  }
  return projects.length
}
