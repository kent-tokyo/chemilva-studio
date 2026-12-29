import type { ImportedRecord } from '@/lib/masters/model'
import { databases, newId, type CustomMaster, type CustomRecord, type ItemKind, type MasterField, type Workspace } from './db'
import { unique } from './formulations'
import { tracked } from './saveState'

const now = () => new Date().toISOString()

export async function saveMaster(
  workspace: Workspace,
  input: { id?: string; projectId: string; name: string; targets: ItemKind[]; fields: MasterField[] },
): Promise<string> {
  const db = databases[workspace]
  const at = now()
  const id = input.id ?? newId('mst', workspace)
  const values = {
    name: input.name.trim(),
    targets: input.targets,
    fields: input.fields.map((f) => ({ ...f, name: f.name.trim() })),
    updatedAt: at,
  }
  await unique(() =>
    db.transaction('rw', db.customMasters, async () => {
      if (!input.id) {
        await db.customMasters.add({ ...values, id, projectId: input.projectId, archived: false, createdAt: at })
        return
      }
      const stored = await db.customMasters.get(id)
      if (!stored) throw new Error('master not found')
      // Records hold values under the field ID: a field may be renamed or hidden, never dropped or retyped.
      const next = new Map(values.fields.map((f) => [f.id, f]))
      if (stored.fields.some((f) => next.get(f.id)?.type !== f.type)) throw new Error('field removed or retyped')
      await db.customMasters.update(id, values)
    }),
  )
  return id
}

export async function saveMasterRecord(
  workspace: Workspace,
  master: CustomMaster,
  input: { id?: string; code: string; name: string; values: Record<string, string> },
) {
  const db = databases[workspace]
  const at = now()
  const values = { code: input.code.trim(), name: input.name.trim(), values: input.values, updatedAt: at }
  await unique(async () => {
    if (input.id) await db.customRecords.update(input.id, values)
    else await db.customRecords.add(newRecord(workspace, master, values, at))
  })
}

function newRecord(workspace: Workspace, master: CustomMaster, values: ImportedRecord, at: string): CustomRecord {
  return {
    ...values,
    id: newId('mrc', workspace),
    projectId: master.projectId,
    masterId: master.id,
    archived: false,
    createdAt: at,
    updatedAt: at,
  }
}

/** Adds new codes and updates known ones, all or nothing. Fields without a column keep their values. */
export async function importMasterRecords(workspace: Workspace, master: CustomMaster, records: ImportedRecord[]) {
  const db = databases[workspace]
  await tracked(() =>
    db.transaction('rw', db.customRecords, async () => {
      const stored = await db.customRecords.where('masterId').equals(master.id).toArray()
      const byCode = new Map(stored.map((r) => [r.code, r]))
      const at = now()
      await db.customRecords.bulkPut(
        records.map((record) => {
          const old = byCode.get(record.code)
          return old
            ? { ...old, name: record.name, values: { ...old.values, ...record.values }, updatedAt: at }
            : newRecord(workspace, master, record, at)
        }),
      )
    }),
  )
}
