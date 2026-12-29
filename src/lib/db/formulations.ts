import { compact, type CustomValues, type Names } from '@/lib/names'
import { lineError, type Basis, type Line, type RevisionRef } from '@/lib/composition/model'
import { databases, newId, type Item, type ItemKind, type Revision, type StudioDb, type Supplier, type Workspace } from './db'
import { tracked } from './saveState'

export class DuplicateCode extends Error {}
export class InUse extends Error {
  readonly usages: string[]
  constructor(usages: string[]) {
    super('in use')
    this.usages = usages
  }
}
export class InvalidLines extends Error {}

const now = () => new Date().toISOString()

/** Reports a value that must be unique, such as a code, as DuplicateCode. */
export async function unique<T>(write: () => Promise<T>): Promise<T> {
  try {
    return await tracked(write)
  } catch (error) {
    // Dexie wraps the same failure in a ModifyError when an existing row is updated.
    const { name, failures = [] } = error as { name?: string; failures?: { name?: string }[] }
    if (name === 'ConstraintError' || failures.some((f) => f.name === 'ConstraintError')) throw new DuplicateCode()
    throw error
  }
}

export async function saveSupplier(
  workspace: Workspace,
  input: { id?: string; projectId: string; code: string; name: string; names?: Names; custom?: CustomValues },
): Promise<void> {
  const db = databases[workspace]
  const values = {
    code: input.code.trim(),
    name: input.name.trim(),
    names: compact(input.names),
    custom: compact(input.custom),
    updatedAt: now(),
  }
  await unique(async () => {
    if (input.id) await db.suppliers.update(input.id, values)
    else {
      await db.suppliers.add({
        ...values,
        id: newId('sup', workspace),
        projectId: input.projectId,
        archived: false,
        createdAt: values.updatedAt,
      })
    }
  })
}

export async function setArchived(workspace: Workspace, table: 'suppliers' | 'items' | 'customMasters' | 'customRecords', id: string, archived: boolean) {
  await tracked(() => databases[workspace][table].update(id, { archived, updatedAt: now() }))
}

/** Chosen record for each custom master; null clears it. Masters that are not listed keep theirs. */
export type Links = Record<string, string | null>

async function putLinks(db: StudioDb, item: { id: string; projectId: string }, links: Links) {
  for (const [masterId, recordId] of Object.entries(links)) {
    if (recordId) await db.itemLinks.put({ projectId: item.projectId, itemId: item.id, masterId, recordId })
    else await db.itemLinks.delete([item.id, masterId])
  }
}

function draftOf(workspace: Workspace, item: Item, number: number, from?: { basis: Basis; lines: Line[] }): Revision {
  return {
    id: newId('rev', workspace),
    projectId: item.projectId,
    itemId: item.id,
    number,
    status: 'draft',
    basis: from?.basis ?? 'mass_percent',
    // New line IDs: the copy is edited on its own.
    lines: (from?.lines ?? []).map((line) => ({ ...line, id: crypto.randomUUID() })),
    note: '',
    createdAt: now(),
    issuedAt: null,
  }
}

export async function createItem(
  workspace: Workspace,
  input: {
    projectId: string
    kind: ItemKind
    code: string
    name: string
    supplierId: string | null
    names?: Names
    custom?: CustomValues
  },
  from?: { basis: Basis; lines: Line[] },
  links: Links = {},
): Promise<Item> {
  const db = databases[workspace]
  const at = now()
  const item: Item = {
    ...input,
    code: input.code.trim(),
    name: input.name.trim(),
    names: compact(input.names),
    custom: compact(input.custom),
    id: newId('itm', workspace),
    archived: false,
    createdAt: at,
    updatedAt: at,
  }
  await unique(() =>
    db.transaction('rw', db.items, db.revisions, db.itemLinks, async () => {
      await db.items.add(item)
      await putLinks(db, item, links)
      await db.revisions.add(draftOf(workspace, item, 1, from))
    }),
  )
  return item
}

export async function updateItem(
  workspace: Workspace,
  id: string,
  values: { code: string; name: string; supplierId: string | null; names?: Names; custom?: CustomValues; links?: Links },
) {
  const db = databases[workspace]
  await unique(() =>
    db.transaction('rw', db.items, db.itemLinks, async () => {
      const item = await db.items.get(id)
      if (!item) throw new Error('item not found')
      await db.items.update(id, {
        code: values.code.trim(),
        name: values.name.trim(),
        supplierId: values.supplierId,
        names: compact(values.names),
        custom: compact(values.custom),
        updatedAt: now(),
      })
      await putLinks(db, item, values.links ?? {})
    }),
  )
}

export async function saveDraft(workspace: Workspace, id: string, basis: Basis, lines: Line[], note: string) {
  const db = databases[workspace]
  await tracked(() =>
    db.transaction('rw', db.revisions, async () => {
      // An issued revision is immutable.
      if ((await db.revisions.get(id))?.status !== 'draft') throw new Error('not a draft')
      await db.revisions.update(id, { basis, lines, note })
    }),
  )
}

async function refsOf(workspace: Workspace, projectId: string): Promise<Map<string, RevisionRef>> {
  const all = await databases[workspace].revisions.where('projectId').equals(projectId).toArray()
  return new Map(all.map((r) => [r.id, r]))
}

export async function issueRevision(workspace: Workspace, id: string) {
  const db = databases[workspace]
  await tracked(() =>
    db.transaction('rw', db.revisions, db.substances, db.items, async () => {
      const revision = await db.revisions.get(id)
      if (revision?.status !== 'draft') throw new Error('not a draft')
      const revisions = await refsOf(workspace, revision.projectId)
      const substances = new Set(await db.substances.where('projectId').equals(revision.projectId).primaryKeys())
      const invalid = revision.lines.some((line) => lineError(line, revision.itemId, revisions, substances))
      if (revision.lines.length === 0 || invalid) throw new InvalidLines()
      const at = now()
      await db.revisions.update(id, { status: 'issued', issuedAt: at })
      await db.items.update(revision.itemId, { updatedAt: at })
    }),
  )
}

/** Starts the next revision from the newest one, or returns the draft that exists. */
export async function reviseItem(workspace: Workspace, item: Item, change?: (lines: Line[]) => Line[]) {
  const db = databases[workspace]
  return tracked(() =>
    db.transaction('rw', db.revisions, async () => {
      const revisions = await db.revisions.where('itemId').equals(item.id).sortBy('number')
      const newest = revisions.at(-1)
      let draft = newest?.status === 'draft' ? newest : undefined
      if (!draft) {
        draft = draftOf(workspace, item, (newest?.number ?? 0) + 1, newest)
        await db.revisions.add(draft)
      }
      if (change) {
        draft = { ...draft, lines: change(draft.lines) }
        await db.revisions.put(draft)
      }
      return draft.id
    }),
  )
}

/** Points a product or material at a newer revision in its draft. Issued revisions stay as they are. */
export async function createSwitchDraft(workspace: Workspace, item: Item, from: string[], to: string) {
  return reviseItem(workspace, item, (lines) =>
    lines.map((line) =>
      line.component.kind === 'material' && from.includes(line.component.revisionId)
        ? { ...line, component: { kind: 'material', revisionId: to } }
        : line,
    ),
  )
}

export function duplicateItem(
  workspace: Workspace,
  item: Item,
  source: Revision | undefined,
  code: string,
  name: string,
  extra: { names?: Names; custom?: CustomValues; links?: Links } = item,
) {
  const { projectId, kind, supplierId } = item
  const { names, custom, links } = extra
  return createItem(workspace, { projectId, kind, supplierId, code, name, names, custom }, source, links)
}

/** A revision that another one uses cannot be deleted. */
export async function deleteRevision(workspace: Workspace, id: string) {
  const db = databases[workspace]
  await tracked(() =>
    db.transaction('rw', db.revisions, db.items, db.itemLinks, db.sds, db.sdsRevisions, async () => {
      const revision = await db.revisions.get(id)
      if (!revision) return
      // An SDS keeps pointing at the formulation it was written from.
      const documents = await db.sdsRevisions.where('productRevisionId').equals(id).toArray()
      if (documents.length > 0) {
        const records = await db.sds.bulkGet(documents.map((d) => d.sdsId))
        throw new InUse(documents.map((d, i) => `SDS ${records[i]?.title ?? ''} v${d.number}`))
      }
      const users = (await db.revisions.where('projectId').equals(revision.projectId).toArray()).filter((r) =>
        r.lines.some((l) => l.component.kind === 'material' && l.component.revisionId === id),
      )
      if (users.length > 0) {
        const items = await db.items.bulkGet(users.map((u) => u.itemId))
        throw new InUse(users.map((u, i) => `${items[i]?.code ?? ''} v${u.number}`))
      }
      await db.revisions.delete(id)
      // An item with no revision left has nothing to show.
      if ((await db.revisions.where('itemId').equals(revision.itemId).count()) === 0) {
        await db.items.delete(revision.itemId)
        await db.itemLinks.where('itemId').equals(revision.itemId).delete()
      }
    }),
  )
}

export type { Supplier }
