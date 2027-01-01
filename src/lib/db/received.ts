import { compact } from '@/lib/names'
import { sha256 } from '@/lib/io/backup'
import { MAX_FILE_BYTES, ExtractError } from '@/lib/received/extract'
import { rowError, type Row } from '@/lib/received/model'
import { newLine, type Line } from '@/lib/composition/model'
import { databases, newId, type Item, type ReceivedDoc, type Substance, type Workspace } from './db'
import { createItem, reviseItem } from './formulations'
import { registerSubstance } from './repo'
import { tracked } from './saveState'

/** Originals a workspace may hold, so that a backup of them can still be restored. */
export const MAX_ORIGINAL_BYTES = 120 * 1024 * 1024

export class SameContent extends Error {
  readonly name_: string
  constructor(name: string) {
    super('same content')
    this.name_ = name
  }
}
export class StorageLimit extends Error {}

export type NewReceived = Omit<ReceivedDoc, 'id' | 'attachmentId' | 'createdAt' | 'confirmedAt' | 'materialId' | 'adoptedRevisionId' | 'rows'>

export async function registerReceived(
  workspace: Workspace,
  input: NewReceived,
  file: { name: string; type: string; data: ArrayBuffer },
): Promise<string> {
  if (file.data.byteLength > MAX_FILE_BYTES) throw new ExtractError('tooLarge')
  const db = databases[workspace]
  const digest = await sha256(file.data)
  const id = newId('rcv', workspace)
  const attachmentId = newId('att', workspace)
  await tracked(() =>
    db.transaction('rw', db.received, db.attachments, async () => {
      const mine = await db.attachments.where('projectId').equals(input.projectId).toArray()
      // The content decides, not the file name.
      const same = mine.find((a) => a.sha256 === digest)
      if (same) throw new SameContent(same.name)
      let total = file.data.byteLength
      await db.attachments.each((a) => void (total += a.size))
      if (total > MAX_ORIGINAL_BYTES) throw new StorageLimit()
      await db.attachments.add({
        id: attachmentId,
        projectId: input.projectId,
        name: file.name,
        mimeType: file.type,
        size: file.data.byteLength,
        sha256: digest,
        data: file.data,
      })
      await db.received.add({
        ...input,
        id,
        attachmentId,
        rows: [],
        confirmedAt: null,
        materialId: null,
        adoptedRevisionId: null,
        createdAt: new Date().toISOString(),
      })
    }),
  )
  return id
}

export async function saveRows(workspace: Workspace, id: string, rows: Row[]) {
  await tracked(() => databases[workspace].received.update(id, { rows, confirmedAt: null }))
}

/** A person states that the rows match the original. */
export async function confirmRows(workspace: Workspace, id: string) {
  const db = databases[workspace]
  const doc = await db.received.get(id)
  if (!doc || doc.rows.length === 0 || doc.rows.some(rowError)) throw new Error('rows not ready')
  await tracked(() => db.received.update(id, { confirmedAt: new Date().toISOString() }))
}

export async function updateReceived(
  workspace: Workspace,
  id: string,
  patch: Partial<Pick<ReceivedDoc, 'reviewBy' | 'materialId' | 'ignored'>>,
) {
  await tracked(() => databases[workspace].received.update(id, patch))
}

export async function deleteReceived(workspace: Workspace, id: string) {
  const db = databases[workspace]
  await tracked(() =>
    db.transaction('rw', db.received, db.attachments, async () => {
      const doc = await db.received.get(id)
      if (!doc) return
      await db.received.delete(id)
      await db.attachments.delete(doc.attachmentId)
    }),
  )
}

export interface Operation {
  key: string
  kind: 'add' | 'change' | 'remove'
  /** Absent when the row is removed. */
  row?: Row
}

function amountOf(row: Row): Line['amount'] {
  if (row.min === '') return { type: 'undisclosed' }
  return row.min === row.max ? { type: 'exact', value: row.min } : { type: 'range', min: row.min, max: row.max }
}

/**
 * Puts the chosen changes into a draft of the material: its existing draft, or a new
 * revision. Issued revisions and earlier originals stay as they were.
 */
export async function adopt(
  workspace: Workspace,
  doc: ReceivedDoc,
  target: { item: Item } | { code: string; name: string },
  operations: Operation[],
  source: string,
): Promise<{ itemId: string; revisionId: string }> {
  if (!doc.confirmedAt) throw new Error('not confirmed')
  const db = databases[workspace]
  const substances = new Map<string, Substance>(
    (await db.substances.where('projectId').equals(doc.projectId).toArray()).map((s) => [s.cas, s]),
  )
  for (const { row } of operations) {
    const cas = row?.cas.trim()
    if (!cas || substances.has(cas)) continue
    const name = row!.name.trim() || cas
    await registerSubstance(workspace, { projectId: doc.projectId, cas, name, inputText: cas })
    substances.set(cas, (await db.substances.where('[projectId+cas]').equals([doc.projectId, cas]).first())!)
  }

  const item =
    'item' in target
      ? target.item
      : await createItem(workspace, {
          projectId: doc.projectId,
          kind: 'material',
          code: target.code,
          name: target.name,
          supplierId: doc.supplierId,
          custom: compact({}),
        })

  const casOf = new Map([...substances.values()].map((s) => [s.id, s.cas]))
  const keyOf = ({ component }: Line) =>
    component.kind === 'substance'
      ? casOf.get(component.substanceId)
      : component.kind === 'undisclosed'
        ? `name:${component.name}`
        : undefined
  const lineOf = (row: Row): Line => {
    const cas = row.cas.trim()
    return {
      ...newLine(row.basis),
      component: cas
        ? { kind: 'substance', substanceId: substances.get(cas)!.id }
        : { kind: 'undisclosed', name: row.name.trim() },
      amount: amountOf(row),
      source: `${source} ${row.location}`.trim().slice(0, 1000),
    }
  }

  const revisionId = await reviseItem(workspace, item, (lines) => {
    // A substance listed twice has keys "cas", "cas#2", matching the lines in order.
    const seen = new Map<string, number>()
    const next = lines.flatMap((line) => {
      const base = keyOf(line)
      if (base === undefined) return [line]
      const n = (seen.get(base) ?? 0) + 1
      seen.set(base, n)
      const operation = operations.find((o) => o.key === (n === 1 ? base : `${base}#${n}`))
      if (!operation) return [line]
      return operation.row ? [lineOf(operation.row)] : []
    })
    const present = new Set<string>()
    const count = new Map<string, number>()
    for (const line of lines) {
      const base = keyOf(line)
      if (base === undefined) continue
      const n = (count.get(base) ?? 0) + 1
      count.set(base, n)
      present.add(n === 1 ? base : `${base}#${n}`)
    }
    return [...next, ...operations.filter((o) => o.row && !present.has(o.key)).map((o) => lineOf(o.row!))]
  })
  await tracked(() => db.received.update(doc.id, { materialId: item.id, adoptedRevisionId: revisionId }))
  return { itemId: item.id, revisionId }
}
