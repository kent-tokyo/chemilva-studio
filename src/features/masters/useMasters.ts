import { useLiveQuery } from 'dexie-react-hooks'
import { useStudio } from '@/app/context'
import { databases, type CustomMaster, type CustomRecord, type ItemKind } from '@/lib/db/db'

export interface Masters {
  /** Every master of the project, by name. */
  all: CustomMaster[]
  /** The masters offered for a material or product. */
  of: (kind: ItemKind) => CustomMaster[]
  records: Map<string, CustomRecord>
  recordsOf: (masterId: string) => CustomRecord[]
  /** The record of one master chosen for an item. */
  chosen: (itemId: string, masterId: string) => CustomRecord | undefined
  /** How many materials and products chose each record. */
  uses: Map<string, number>
}

/** The masters alone, for menus. */
export function useMasterList(): CustomMaster[] {
  const { workspace, active } = useStudio()
  const all = useLiveQuery(
    () => databases[workspace].customMasters.where('projectId').equals(active?.id ?? '').sortBy('name'),
    [workspace, active?.id],
  )
  return (all ?? []).filter((m) => !m.archived)
}

/** Every custom master of the current project with its records; `undefined` while it loads. */
export function useMasters(): Masters | undefined {
  const { workspace, active } = useStudio()
  return useLiveQuery(async () => {
    const db = databases[workspace]
    const id = active?.id ?? ''
    const [all, rows, links] = await Promise.all([
      db.customMasters.where('projectId').equals(id).sortBy('name'),
      db.customRecords.where('projectId').equals(id).sortBy('code'),
      db.itemLinks.where('projectId').equals(id).toArray(),
    ])
    const records = new Map(rows.map((r) => [r.id, r]))
    const grouped = new Map<string, CustomRecord[]>()
    for (const row of rows) {
      const group = grouped.get(row.masterId)
      if (group) group.push(row)
      else grouped.set(row.masterId, [row])
    }
    const byItem = new Map(links.map((l) => [`${l.itemId} ${l.masterId}`, l.recordId]))
    const uses = new Map<string, number>()
    for (const link of links) uses.set(link.recordId, (uses.get(link.recordId) ?? 0) + 1)
    return {
      all,
      of: (kind: ItemKind) => all.filter((m) => !m.archived && m.targets.includes(kind)),
      records,
      recordsOf: (masterId: string) => grouped.get(masterId) ?? [],
      chosen: (itemId: string, masterId: string) => records.get(byItem.get(`${itemId} ${masterId}`) ?? ''),
      uses,
    }
  }, [workspace, active?.id])
}
