import { databases, newId, type SdsRecord, type SdsRevision, type Workspace } from './db'
import { tracked } from './saveState'
import type { SdsDocument } from '@/lib/sds/model'

const now = () => new Date().toISOString()

export class SdsDraftExists extends Error {}
export class SdsBlocked extends Error {}

export async function createSds(
  workspace: Workspace,
  input: { projectId: string; productRevisionId: string; itemId: string; title: string; document: SdsDocument },
) {
  const db = databases[workspace]
  const at = now()
  const sds: SdsRecord = { id: newId('sds', workspace), projectId: input.projectId, itemId: input.itemId, title: input.title, createdAt: at, updatedAt: at }
  const revision: SdsRevision = {
    id: newId('sdv', workspace),
    projectId: input.projectId,
    sdsId: sds.id,
    productRevisionId: input.productRevisionId,
    number: 1,
    status: 'draft',
    reason: '',
    document: { ...input.document, revision: '1', supersedes: null },
    manual: [],
    logo: '',
    createdAt: at,
    issuedAt: null,
  }
  await tracked(() =>
    db.transaction('rw', db.sds, db.sdsRevisions, async () => {
      await db.sds.add(sds)
      await db.sdsRevisions.add(revision)
    }),
  )
  return sds.id
}

/** Only drafts change; an issued revision is never written again. */
export async function saveSdsDraft(
  workspace: Workspace,
  id: string,
  patch: Partial<Pick<SdsRevision, 'document' | 'manual' | 'logo' | 'reason' | 'productRevisionId' | 'withheld'>>,
) {
  const db = databases[workspace]
  await tracked(() =>
    db.transaction('rw', db.sds, db.sdsRevisions, async () => {
      const revision = await db.sdsRevisions.get(id)
      if (!revision || revision.status !== 'draft') return
      await db.sdsRevisions.update(id, patch)
      await db.sds.update(revision.sdsId, { updatedAt: now() })
    }),
  )
}

/** `errors` is the engine's count for exactly this document; any error stops the issue. */
export async function issueSds(workspace: Workspace, id: string, errors: number) {
  if (errors > 0) throw new SdsBlocked()
  const db = databases[workspace]
  await tracked(() => db.sdsRevisions.where('id').equals(id).modify({ status: 'issued', issuedAt: now() }))
}

export async function reviseSds(workspace: Workspace, sdsId: string, reason: string, today: string) {
  const db = databases[workspace]
  return tracked(() =>
    db.transaction('rw', db.sds, db.sdsRevisions, async () => {
      const all = await db.sdsRevisions.where('sdsId').equals(sdsId).sortBy('number')
      const last = all.at(-1)
      if (!last) return null
      if (last.status === 'draft') throw new SdsDraftExists()
      const number = last.number + 1
      const revision: SdsRevision = {
        ...last,
        id: newId('sdv', workspace),
        number,
        status: 'draft',
        reason,
        document: { ...last.document, revision: String(number), supersedes: last.document.issued_on, issued_on: today },
        createdAt: now(),
        issuedAt: null,
      }
      await db.sdsRevisions.add(revision)
      await db.sds.update(sdsId, { updatedAt: now() })
      return revision.id
    }),
  )
}

export async function duplicateSds(workspace: Workspace, sdsId: string, title: string) {
  const db = databases[workspace]
  const sds = await db.sds.get(sdsId)
  const last = (await db.sdsRevisions.where('sdsId').equals(sdsId).sortBy('number')).at(-1)
  if (!sds || !last) return null
  const id = await createSds(workspace, {
    projectId: sds.projectId,
    itemId: sds.itemId,
    productRevisionId: last.productRevisionId,
    title,
    document: structuredClone(last.document),
  })
  await db.sdsRevisions.where('sdsId').equals(id).modify({ manual: last.manual, logo: last.logo, ...(last.withheld && { withheld: last.withheld }) })
  return id
}

/** Removes a draft. An SDS without any revision left is removed with it. */
export async function deleteSdsDraft(workspace: Workspace, id: string) {
  const db = databases[workspace]
  await tracked(() =>
    db.transaction('rw', db.sds, db.sdsRevisions, async () => {
      const revision = await db.sdsRevisions.get(id)
      if (!revision || revision.status !== 'draft') return
      await db.sdsRevisions.delete(id)
      if ((await db.sdsRevisions.where('sdsId').equals(revision.sdsId).count()) === 0) await db.sds.delete(revision.sdsId)
    }),
  )
}
