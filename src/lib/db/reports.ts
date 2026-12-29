import { databases, newId, type PrtrRecord, type Report, type Survey, type Workspace } from './db'
import { tracked } from './saveState'

type Draft<T> = Omit<T, 'id' | 'createdAt' | 'updatedAt'>

export async function saveReport(workspace: Workspace, id: string | null, input: Draft<Survey> | Draft<PrtrRecord>): Promise<string> {
  const db = databases[workspace]
  const key = id ?? newId('rep', workspace)
  await tracked(() =>
    db.transaction('rw', db.reports, async () => {
      const old = id ? await db.reports.get(id) : undefined
      if (id && !old) throw new Error('report not found')
      const at = new Date().toISOString()
      await db.reports.put({ ...input, title: input.title.trim(), id: key, createdAt: old?.createdAt ?? at, updatedAt: at } as Report)
    }),
  )
  return key
}

/** Adds one customer file to a survey; earlier ones are never changed. */
export async function keepIssued(workspace: Workspace, id: string, csv: string) {
  const db = databases[workspace]
  await tracked(() =>
    db.transaction('rw', db.reports, async () => {
      const report = await db.reports.get(id)
      if (report?.kind !== 'survey') throw new Error('report not found')
      await db.reports.put({ ...report, issued: [...report.issued, { at: new Date().toISOString(), csv }] } satisfies Survey)
    }),
  )
}
