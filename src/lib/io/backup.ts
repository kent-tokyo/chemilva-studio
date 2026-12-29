import { z } from 'zod'
import { bases, lineSchema } from '@/lib/composition/model'
import { newId, type Attachment, type Project, type StudioDb, type Substance } from '@/lib/db/db'

export const BACKUP_FORMAT = 'chemilva-studio-backup'
export const BACKUP_VERSION = 3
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

const stamp = z.iso.datetime()
const supplierSchema = z.strictObject({
  id,
  projectId: id,
  code: z.string().min(1).max(100),
  name: z.string().min(1).max(300),
  archived: z.boolean(),
  createdAt: stamp,
  updatedAt: stamp,
})
const itemSchema = z.strictObject({
  id,
  projectId: id,
  kind: z.enum(['material', 'product']),
  code: z.string().min(1).max(100),
  name: z.string().min(1).max(300),
  supplierId: id.nullable(),
  archived: z.boolean(),
  createdAt: stamp,
  updatedAt: stamp,
})
const revisionSchema = z.strictObject({
  id,
  projectId: id,
  itemId: id,
  number: z.number().int().positive(),
  status: z.enum(['draft', 'issued']),
  basis: z.enum(bases),
  lines: z.array(lineSchema),
  note: z.string().max(1000),
  createdAt: stamp,
  issuedAt: stamp.nullable(),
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
/** Format 2 was written by 0.2.0, before formulations existed. */
const recordsV2 = { ...recordsV1, substances: z.array(substanceSchema) }
const manifestV2 = { ...manifestV1, substances: size }
const backupV2 = z.strictObject({
  ...envelope,
  formatVersion: z.literal(2),
  records: z.strictObject(recordsV2),
  manifest: z.strictObject(manifestV2),
})
const backupV3 = z.strictObject({
  ...envelope,
  formatVersion: z.literal(BACKUP_VERSION),
  records: z.strictObject({
    ...recordsV2,
    suppliers: z.array(supplierSchema),
    items: z.array(itemSchema),
    revisions: z.array(revisionSchema),
  }),
  manifest: z.strictObject({ ...manifestV2, suppliers: size, items: size, revisions: size }),
})

export type Backup = z.infer<typeof backupV3>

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
  const tables = [db.projects, db.settings, db.attachments, db.substances, db.suppliers, db.items, db.revisions]
  const [projects, settings, attachments, substances, suppliers, items, revisions] = await db.transaction(
    'r',
    tables,
    () =>
      Promise.all([
        db.projects.toArray(),
        db.settings.toArray(),
        db.attachments.toArray(),
        db.substances.toArray(),
        db.suppliers.toArray(),
        db.items.toArray(),
        db.revisions.toArray(),
      ]),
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
      suppliers,
      items,
      revisions,
      attachments: attachments.map(({ data, ...meta }) => ({ ...meta, dataBase64: toBase64(data) })),
    },
    manifest: {
      projects: projects.length,
      settings: settings.length,
      substances: substances.length,
      suppliers: suppliers.length,
      items: items.length,
      revisions: revisions.length,
      attachments: attachments.map(({ id, name, size, sha256 }) => ({ id, name, size, sha256 })),
    },
  }
  return { ...body, integrity: { algorithm: 'SHA-256', digest: await digestOf(body) } }
}

type Parsed = z.infer<typeof backupV1> | z.infer<typeof backupV2> | Backup

function upgrade(parsed: Parsed): Backup {
  if (parsed.formatVersion === BACKUP_VERSION) return parsed as Backup
  const old = parsed as z.infer<typeof backupV2>
  return {
    ...old,
    formatVersion: BACKUP_VERSION,
    records: { ...old.records, substances: old.records.substances ?? [], suppliers: [], items: [], revisions: [] },
    manifest: { ...old.manifest, substances: old.manifest.substances ?? 0, suppliers: 0, items: 0, revisions: 0 },
  }
}

/** Every reference stays inside its own project and points at something in the file. */
function formulationsLinked({ projects, substances, suppliers, items, revisions }: Backup['records']): boolean {
  const projectIds = new Set(projects.map((p) => p.id))
  const byId = <T extends { id: string }>(rows: T[]) => new Map(rows.map((row) => [row.id, row]))
  const [supplierMap, itemMap, revisionMap, substanceMap] = [byId(suppliers), byId(items), byId(revisions), byId(substances)]
  const distinct = (keys: string[]) => new Set(keys).size === keys.length
  return (
    supplierMap.size === suppliers.length &&
    itemMap.size === items.length &&
    revisionMap.size === revisions.length &&
    distinct(suppliers.map((s) => `${s.projectId} ${s.code}`)) &&
    distinct(items.map((i) => `${i.projectId} ${i.code}`)) &&
    distinct(revisions.map((r) => `${r.itemId} ${r.number}`)) &&
    suppliers.every((s) => projectIds.has(s.projectId)) &&
    items.every(
      (i) => projectIds.has(i.projectId) && (!i.supplierId || supplierMap.get(i.supplierId)?.projectId === i.projectId),
    ) &&
    revisions.every(
      (r) =>
        itemMap.get(r.itemId)?.projectId === r.projectId &&
        r.lines.every(({ component }) => {
          if (component.kind === 'substance') return substanceMap.get(component.substanceId)?.projectId === r.projectId
          if (component.kind === 'material') return revisionMap.get(component.revisionId)?.projectId === r.projectId
          return true
        }),
    )
  )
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

  const schemas = { 1: backupV1, 2: backupV2, 3: backupV3 } as const
  const parsed = schemas[head.data.formatVersion as keyof typeof schemas]?.safeParse(raw)
  if (!parsed?.success) throw new BackupError('invalid')
  const { integrity, ...body } = parsed.data
  // The digest covers the file as written, so it is checked before any upgrade.
  if ((await digestOf(body as Omit<Backup, 'integrity'>)) !== integrity.digest) throw new BackupError('integrity')
  const backup = upgrade(parsed.data)

  const { projects, settings, attachments, substances, suppliers, items, revisions } = backup.records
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
  if (
    backup.manifest.suppliers !== suppliers.length ||
    backup.manifest.items !== items.length ||
    backup.manifest.revisions !== revisions.length ||
    !formulationsLinked(backup.records)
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
  const remap = <T extends { id: string }>(rows: T[], kind: Parameters<typeof newId>[0]) =>
    new Map(rows.map((row) => [row.id, newId(kind)]))
  const substanceIds = remap(backup.records.substances, 'sub')
  const supplierIds = remap(backup.records.suppliers, 'sup')
  const itemIds = remap(backup.records.items, 'itm')
  const revisionIds = remap(backup.records.revisions, 'rev')

  const substances: Substance[] = backup.records.substances.map((substance) => ({
    ...substance,
    id: substanceIds.get(substance.id)!,
    projectId: ids.get(substance.projectId)!,
  }))
  const suppliers = backup.records.suppliers.map((s) => ({
    ...s,
    id: supplierIds.get(s.id)!,
    projectId: ids.get(s.projectId)!,
  }))
  const items = backup.records.items.map((i) => ({
    ...i,
    id: itemIds.get(i.id)!,
    projectId: ids.get(i.projectId)!,
    supplierId: i.supplierId ? supplierIds.get(i.supplierId)! : null,
  }))
  const revisions = backup.records.revisions.map((r) => ({
    ...r,
    id: revisionIds.get(r.id)!,
    projectId: ids.get(r.projectId)!,
    itemId: itemIds.get(r.itemId)!,
    lines: r.lines.map((line) => {
      const { component } = line
      if (component.kind === 'substance') {
        return { ...line, component: { ...component, substanceId: substanceIds.get(component.substanceId)! } }
      }
      if (component.kind === 'material') {
        return { ...line, component: { ...component, revisionId: revisionIds.get(component.revisionId)! } }
      }
      return line
    }),
  }))
  try {
    const tables = [db.projects, db.attachments, db.substances, db.suppliers, db.items, db.revisions]
    await db.transaction('rw', tables, async () => {
      await db.projects.bulkAdd(projects)
      await db.attachments.bulkAdd(attachments)
      await db.substances.bulkAdd(substances)
      await db.suppliers.bulkAdd(suppliers)
      await db.items.bulkAdd(items)
      await db.revisions.bulkAdd(revisions)
    })
  } catch (error) {
    throw new BackupError(isQuotaError(error) ? 'quota' : 'unknown')
  }
  return projects.length
}
