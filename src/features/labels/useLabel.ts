import { useLiveQuery } from 'dexie-react-hooks'
import { useStudio } from '@/app/context'
import { databases, type LabelRecord, type SdsRevision } from '@/lib/db/db'

export interface LabelData {
  label: LabelRecord
  revision: SdsRevision
  /** A later issued version of the same SDS, if there is one. */
  newer: SdsRevision | null
  /** The product has an issued version later than the one the SDS was written from. */
  productMoved: boolean
}

export function useLabel(id: string): LabelData | null | undefined {
  const { workspace } = useStudio()
  return useLiveQuery(async () => {
    const db = databases[workspace]
    const label = await db.labels.get(id)
    const revision = label && (await db.sdsRevisions.get(label.sdsRevisionId))
    if (!label || !revision) return null
    const later = (await db.sdsRevisions.where('sdsId').equals(revision.sdsId).toArray())
      .filter((r) => r.status === 'issued' && r.number > revision.number)
      .sort((a, b) => b.number - a.number)
    const used = await db.revisions.get(revision.productRevisionId)
    const productMoved =
      !!used &&
      (await db.revisions.where('itemId').equals(used.itemId).toArray()).some(
        (r) => r.status === 'issued' && r.number > used.number,
      )
    return { label, revision, newer: later[0] ?? null, productMoved }
  }, [workspace, id])
}
