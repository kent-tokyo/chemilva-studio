import { compact } from '@/lib/names'
import { databases, type FieldDef, type FieldTarget, type Workspace } from './db'
import { tracked } from './saveState'

/** Replaces the custom fields of one master. Values of a removed field are removed with it. */
export async function saveFieldDefs(
  workspace: Workspace,
  projectId: string,
  target: FieldTarget,
  defs: Pick<FieldDef, 'id' | 'labels'>[],
) {
  const db = databases[workspace]
  const next: FieldDef[] = defs.map((d, order) => ({ id: d.id, projectId, target, labels: compact(d.labels), order }))
  await tracked(() =>
    db.transaction('rw', db.fieldDefs, db.suppliers, db.items, db.substances, async () => {
      const before = (await db.fieldDefs.where('projectId').equals(projectId).toArray()).filter((d) => d.target === target)
      const removed = before.map((d) => d.id).filter((id) => !next.some((d) => d.id === id))
      await db.fieldDefs.bulkDelete(removed)
      await db.fieldDefs.bulkPut(next)
      if (removed.length === 0) return
      const strip = (record: { custom?: Record<string, string> }) => {
        for (const id of removed) delete record.custom?.[id]
      }
      if (target === 'supplier') await db.suppliers.where('projectId').equals(projectId).modify(strip)
      else if (target === 'substance') await db.substances.where('projectId').equals(projectId).modify(strip)
      else await db.items.where('projectId').equals(projectId).modify(strip)
    }),
  )
}
