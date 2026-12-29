import { useLiveQuery } from 'dexie-react-hooks'
import { useStudio } from '@/app/context'
import { databases } from '@/lib/db/db'
import { balances } from '@/lib/inventory/model'

/** Stock, work and SDS records of the current project; `undefined` while loading. */
export function useStock() {
  const { workspace, active } = useStudio()
  return useLiveQuery(async () => {
    const db = databases[workspace]
    const id = active?.id ?? ''
    const [items, revisions, locations, containers, moves, works, sds, sdsRevisions] = await Promise.all([
      db.items.where('projectId').equals(id).toArray(),
      db.revisions.where('projectId').equals(id).toArray(),
      db.locations.where('projectId').equals(id).toArray(),
      db.containers.where('projectId').equals(id).toArray(),
      db.stockMoves.where('projectId').equals(id).toArray(),
      db.works.where('projectId').equals(id).toArray(),
      db.sds.where('projectId').equals(id).toArray(),
      db.sdsRevisions.where('projectId').equals(id).toArray(),
    ])
    const item = new Map(items.map((i) => [i.id, i]))
    const revision = new Map(revisions.map((r) => [r.id, r]))
    const location = new Map(locations.map((l) => [l.id, l]))
    moves.sort((a, b) => a.at.localeCompare(b.at))
    return {
      items: items.filter((i) => i.kind === 'product'),
      revisions,
      locations,
      containers,
      works,
      moves,
      locationName: (locationId: string) => {
        const l = location.get(locationId)
        return l ? `${l.site} / ${l.name}` : ''
      },
      /** "P-1 Thinner v2" */
      productName: (itemId: string, revisionId: string) =>
        `${item.get(itemId)?.code ?? ''} ${item.get(itemId)?.name ?? ''} v${revision.get(revisionId)?.number ?? '?'}`,
      stock: (containerId: string) => balances(moves.filter((m) => m.containerId === containerId)),
      /** A later version of the product has been issued since. */
      revised: (itemId: string, revisionId: string) => {
        const held = revision.get(revisionId)?.number ?? 0
        return revisions.some((r) => r.itemId === itemId && r.status === 'issued' && r.number > held)
      },
      /** The SDS to open for this product version: issued before draft, newest first. */
      sdsFor: (itemId: string, revisionId: string) => {
        const ids = new Set(sds.filter((s) => s.itemId === itemId).map((s) => s.id))
        const own = sdsRevisions
          .filter((r) => ids.has(r.sdsId))
          .sort((a, b) => Number(b.status === 'issued') - Number(a.status === 'issued') || b.createdAt.localeCompare(a.createdAt))
        const exact = own.find((r) => r.productRevisionId === revisionId)
        const found = exact ?? own[0]
        return found ? { ...found, otherVersion: !exact } : null
      },
    }
  }, [workspace, active?.id])
}

export type Stock = NonNullable<ReturnType<typeof useStock>>

export const today = () => new Date().toLocaleDateString('sv-SE')
