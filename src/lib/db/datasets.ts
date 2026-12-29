import { z } from 'zod'
import { checkDatasets } from '@/lib/engine/client'
import { databases, newId, type Workspace } from './db'
import { tracked } from './saveState'

export class DatasetError extends Error {
  readonly code: 'tooLarge' | 'invalid'
  readonly detail: string
  constructor(code: DatasetError['code'], detail = '') {
    super(code)
    this.code = code
    this.detail = detail
  }
}

const MAX_BYTES = 30 * 1024 * 1024

// Only what the screen lists; the engine validates the whole file.
const head = z.array(
  z.object({
    id: z.string(),
    jurisdiction: z.string(),
    edition: z.string(),
    available_from: z.string(),
    available_until: z.string(),
    source: z.object({ publisher: z.string(), terms_url: z.string() }),
  }),
)

export async function importDatasets(workspace: Workspace, projectId: string, file: File) {
  if (file.size > MAX_BYTES) throw new DatasetError('tooLarge')
  const text = await file.text()
  const checked = await checkDatasets(text)
  if (!checked.ok) throw new DatasetError('invalid', checked.message)
  const raw = JSON.parse(text) as unknown[]
  const datasets = head.parse(raw)
  const db = databases[workspace]
  await tracked(() =>
    db.transaction('rw', db.ghsDatasets, async () => {
      for (const [index, dataset] of datasets.entries()) {
        // Importing an edition again replaces it.
        await db.ghsDatasets.where('[projectId+datasetId]').equals([projectId, dataset.id]).delete()
        await db.ghsDatasets.add({
          id: newId('ghs', workspace),
          projectId,
          datasetId: dataset.id,
          jurisdiction: dataset.jurisdiction,
          edition: dataset.edition,
          availableFrom: dataset.available_from,
          availableUntil: dataset.available_until,
          publisher: dataset.source.publisher,
          termsUrl: dataset.source.terms_url,
          json: JSON.stringify(raw[index]),
          importedAt: new Date().toISOString(),
        })
      }
    }),
  )
}

const contents = z.looseObject({
  source: z.looseObject({ retrieved_on: z.string() }),
  records: z.array(z.looseObject({ cas_numbers: z.array(z.string()) })),
})

/** Which of the given CAS numbers a stored dataset has a record for. Listed is not classified. */
export function coverageOf(json: string, cas: string[]) {
  const { source, records } = contents.parse(JSON.parse(json))
  const listed = new Set(records.flatMap((r) => r.cas_numbers))
  const missing = cas.filter((c) => !listed.has(c))
  return { records: records.length, retrievedOn: source.retrieved_on, found: cas.length - missing.length, missing }
}

export async function removeDataset(workspace: Workspace, id: string) {
  await tracked(() => databases[workspace].ghsDatasets.delete(id))
}
