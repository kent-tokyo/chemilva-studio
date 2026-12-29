import { z } from 'zod'
import { newId, type Attachment, type Project, type StudioDb } from '@/lib/db/db'

export const BACKUP_FORMAT = 'chemilva-studio-backup'
export const BACKUP_VERSION = 1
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

const recordsSchema = z.strictObject({
  projects: z.array(
    z.strictObject({ id, name: z.string().min(1).max(100), createdAt: z.iso.datetime(), updatedAt: z.iso.datetime() }),
  ),
  settings: z.array(z.strictObject({ key: z.string(), value: z.string() })),
  attachments: z.array(
    z.strictObject({ id, projectId: id, name: z.string(), mimeType: z.string(), size, sha256: hash, dataBase64: z.string() }),
  ),
})

const backupSchema = z.strictObject({
  format: z.literal(BACKUP_FORMAT),
  formatVersion: z.literal(BACKUP_VERSION),
  createdAt: z.iso.datetime(),
  appVersion: z.string(),
  records: recordsSchema,
  manifest: z.strictObject({
    projects: size,
    settings: size,
    attachments: z.array(z.strictObject({ id, name: z.string(), size, sha256: hash })),
  }),
  integrity: z.strictObject({ algorithm: z.literal('SHA-256'), digest: hash }),
})

export type Backup = z.infer<typeof backupSchema>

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
  const [projects, settings, attachments] = await db.transaction(
    'r',
    [db.projects, db.settings, db.attachments],
    () => Promise.all([db.projects.toArray(), db.settings.toArray(), db.attachments.toArray()]),
  )
  const body: Omit<Backup, 'integrity'> = {
    format: BACKUP_FORMAT,
    formatVersion: BACKUP_VERSION,
    createdAt: new Date().toISOString(),
    appVersion,
    records: {
      projects,
      settings,
      attachments: attachments.map(({ data, ...meta }) => ({ ...meta, dataBase64: toBase64(data) })),
    },
    manifest: {
      projects: projects.length,
      settings: settings.length,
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

  const parsed = backupSchema.safeParse(raw)
  if (!parsed.success) throw new BackupError('invalid')
  const backup = parsed.data
  const { integrity, ...body } = backup
  if ((await digestOf(body)) !== integrity.digest) throw new BackupError('integrity')

  const { projects, settings, attachments } = backup.records
  const projectIds = new Set(projects.map((p) => p.id))
  const listed = new Map(backup.manifest.attachments.map((a) => [a.id, a]))
  if (
    projectIds.size !== projects.length ||
    backup.manifest.projects !== projects.length ||
    backup.manifest.settings !== settings.length ||
    listed.size !== attachments.length ||
    new Set(attachments.map((a) => a.id)).size !== attachments.length ||
    attachments.some((a) => !projectIds.has(a.projectId))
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
  try {
    await db.transaction('rw', db.projects, db.attachments, async () => {
      await db.projects.bulkAdd(projects)
      await db.attachments.bulkAdd(attachments)
    })
  } catch (error) {
    throw new BackupError(isQuotaError(error) ? 'quota' : 'unknown')
  }
  return projects.length
}
