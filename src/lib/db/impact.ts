import { assessChanges, checkSnapshots, engineVersion } from '@/lib/engine/client'
import { currentRevision, identityDocument, leavesOf, snapshotsSchema, type Leaf, type Rule, type Snapshot } from '@/lib/impact/model'
import { databases, newId, type AssessedProduct, type Assessment, type RegDataset, type Workspace } from './db'
import { tracked } from './saveState'

export const MAX_DATASET_BYTES = 20 * 1024 * 1024

export class DatasetRefused extends Error {}
export class AssessFailed extends Error {}

export const snapshotsOf = (dataset: RegDataset): Snapshot[] => snapshotsSchema.parse(JSON.parse(dataset.json))

export async function importDataset(workspace: Workspace, projectId: string, name: string, text: string) {
  if (new Blob([text]).size > MAX_DATASET_BYTES) throw new DatasetRefused('too large')
  const checked = await checkSnapshots(text)
  if (!checked.ok) throw new DatasetRefused(checked.message)
  const id = newId('rds', workspace)
  await tracked(() =>
    databases[workspace].regDatasets.add({ id, projectId, name, json: text, importedAt: new Date().toISOString() }),
  )
  return id
}

/** Everything in a project that a change could reach, with what each thing is made of. */
export async function loadProducts(workspace: Workspace, projectId: string) {
  const db = databases[workspace]
  const where = { projectId }
  const [items, revisions, substances, sds, sdsRevisions, labels] = await Promise.all([
    db.items.where(where).toArray(),
    db.revisions.where(where).toArray(),
    db.substances.where(where).toArray(),
    db.sds.where(where).toArray(),
    db.sdsRevisions.where(where).toArray(),
    db.labels.where(where).toArray(),
  ])
  const things = items
    .filter((item) => !item.archived)
    .flatMap((item) => {
      const revision = currentRevision(item.id, revisions)
      return revision ? [{ item, revision, leaves: leavesOf(revision, items, revisions, substances) }] : []
    })
  return { things, revisions, substances, sds, sdsRevisions, labels }
}

export async function runAssessment(
  workspace: Workspace,
  projectId: string,
  previous: RegDataset,
  current: RegDataset,
  asOf: string,
): Promise<string> {
  const { things, sds, sdsRevisions, labels } = await loadProducts(workspace, projectId)
  // The latest issued version of each SDS is checked as its own document as well.
  const issued = sds.flatMap((record) => {
    const latest = sdsRevisions
      .filter((r) => r.sdsId === record.id && r.status === 'issued')
      .sort((a, b) => b.number - a.number)[0]
    return latest ? [{ record, revision: latest }] : []
  })
  const documents = [
    ...things.map((t) => identityDocument(t.item.id, t.leaves)),
    ...issued.map(({ revision }) => ({ ...revision.document, id: revision.id })),
  ]
  const answer = await assessChanges(JSON.stringify(documents), previous.json, current.json)
  if (!answer.ok) throw new AssessFailed(answer.message)
  const raw = answer.value

  const before = snapshotsOf(previous)
  const after = snapshotsOf(current)
  const entryOf = (law: string, id: string) =>
    [...after, ...before].flatMap((s) => (s.law === law ? s.entries : [])).find((e) => e.id === id)
  const changes: Assessment['changes'] = raw.changes.map((c, i) => {
    const effective = entryOf(c.law, c.entry_id)?.effective
    return {
      law: c.law,
      kind: c.kind,
      legalName: c.legal_name,
      cas: c.cas_numbers,
      manual: raw.manual.includes(i),
      from: effective?.from ?? '',
      until: effective?.until ?? '',
    }
  })

  const products = things.flatMap(({ item, leaves }): AssessedProduct[] => {
    const own = issued.filter((s) => s.record.itemId === item.id)
    const direct = raw.affected
      .filter((a) => a.document_id === item.id)
      .map((a) => ({ change: a.change, route: (leaves[Number(a.component_id)] as Leaf).route }))
    // A change found only in the SDS composition still concerns its product.
    const fromSds = own.flatMap(({ record, revision }) =>
      raw.affected
        .filter((a) => a.document_id === revision.id && !direct.some((d) => d.change === a.change))
        .map((a) => ({
          change: a.change,
          route: `${record.title}: ${revision.document.composition.components.find((c) => c.id === a.component_id)?.name ?? a.component_id}`,
        })),
    )
    const hits = [...direct, ...fromSds]
    const unjudged = leaves.some((l) => !l.cas)
    if (hits.length === 0 && !unjudged) return []
    const versions = sds
      .filter((s) => s.itemId === item.id)
      .flatMap((record) =>
        sdsRevisions
          .filter((r) => r.sdsId === record.id && r.status === 'issued')
          .map((r) => ({ id: r.id, title: record.title, number: r.number })),
      )
    return [
      {
        itemId: item.id,
        code: item.code,
        name: item.name,
        kind: item.kind,
        status: hits.length ? 'review' : 'unjudged',
        hits,
        sds: versions,
        labels: labels.filter((l) => versions.some((v) => v.id === l.sdsRevisionId)).map((l) => ({ id: l.id, name: l.name })),
        note: '',
        done: false,
        history: [],
      },
    ]
  })

  const sourcesOf = (snapshots: Snapshot[]) =>
    snapshots.map((s) => `${s.law}: ${s.source.publisher}, ${s.source.title} (${s.source.retrieved_on}) ${s.source.url}`)
  const id = newId('asm', workspace)
  await tracked(() =>
    databases[workspace].assessments.add({
      id,
      projectId,
      createdAt: new Date().toISOString(),
      previousName: previous.name,
      currentName: current.name,
      previousSources: sourcesOf(before),
      currentSources: sourcesOf(after),
      asOf,
      engineVersion,
      amendment: null,
      changes,
      products,
    }),
  )
  return id
}

/** Every change of the note or the state is added to the history. */
export async function handleProduct(workspace: Workspace, id: string, itemId: string, done: boolean, note: string) {
  const db = databases[workspace]
  await tracked(() =>
    db.transaction('rw', db.assessments, async () => {
      const assessment = await db.assessments.get(id)
      if (!assessment) return
      const at = new Date().toISOString()
      await db.assessments.update(id, {
        products: assessment.products.map((p) =>
          p.itemId === itemId ? { ...p, done, note, history: [...p.history, { at, done, note }] } : p,
        ),
      })
    }),
  )
}

export async function confirmAmendment(workspace: Workspace, id: string, amendment: Assessment['amendment']) {
  await tracked(() => databases[workspace].assessments.update(id, { amendment }))
}

export async function saveCustomerList(workspace: Workspace, projectId: string, customer: string, name: string, rules: Rule[]) {
  await tracked(() =>
    databases[workspace].customerLists.add({
      id: newId('cst', workspace),
      projectId,
      customer,
      name,
      rules,
      importedAt: new Date().toISOString(),
    }),
  )
}
