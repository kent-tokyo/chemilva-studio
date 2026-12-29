import { useLiveQuery } from 'dexie-react-hooks'
import { useStudio } from '@/app/context'
import { databases, type Item, type Revision, type Substance, type Supplier } from '@/lib/db/db'

export interface Formulations {
  substances: Map<string, Substance>
  suppliers: Map<string, Supplier>
  items: Map<string, Item>
  revisions: Map<string, Revision>
  /** Revisions of one item, oldest first. */
  of: (itemId: string) => Revision[]
}

const byId = <T extends { id: string }>(rows: T[]) => new Map(rows.map((row) => [row.id, row]))

/** Everything of the current project; `undefined` while it loads. */
export function useFormulations(): Formulations | undefined {
  const { workspace, active } = useStudio()
  return useLiveQuery(async () => {
    const db = databases[workspace]
    const id = active?.id ?? ''
    const [substances, suppliers, items, revisions] = await Promise.all([
      db.substances.where('projectId').equals(id).toArray(),
      db.suppliers.where('projectId').equals(id).toArray(),
      db.items.where('projectId').equals(id).toArray(),
      db.revisions.where('projectId').equals(id).toArray(),
    ])
    const grouped = new Map<string, Revision[]>()
    for (const revision of revisions.sort((a, b) => a.number - b.number)) {
      grouped.set(revision.itemId, [...(grouped.get(revision.itemId) ?? []), revision])
    }
    return {
      substances: byId(substances),
      suppliers: byId(suppliers),
      items: byId(items),
      revisions: byId(revisions),
      of: (itemId: string) => grouped.get(itemId) ?? [],
    }
  }, [workspace, active?.id])
}
