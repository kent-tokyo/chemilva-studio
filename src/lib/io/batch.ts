import { queryKey, toQuery, normalizeCas, type Query } from '@/lib/engine/cas'
import type { LabelMap, ScreenItem, ScreenOutcome } from '@/lib/engine/schema'
import type { Sheet } from './spreadsheet'

export interface BatchRow {
  line: number
  cells: string[]
  query: Query | null
}

export interface Mapping {
  header: boolean
  cas: number | null
  name: number | null
}

/** Keeps every input line, in order, including blank and repeated ones. */
export function buildRows(sheet: Sheet, mapping: Mapping): { headers: string[]; rows: BatchRow[] } {
  const width = Math.max(...sheet.rows.map((row) => row.length))
  const first = mapping.header ? sheet.rows[0]! : []
  const headers = Array.from({ length: width }, (_, i) => first[i]?.trim() || columnLetter(i))
  const rows = sheet.rows.slice(mapping.header ? 1 : 0).map((source, index) => {
    const cells = Array.from({ length: width }, (_, i) => source[i] ?? '')
    const cas = mapping.cas === null ? '' : cells[mapping.cas]!.trim()
    const name = mapping.name === null ? '' : cells[mapping.name]!.trim()
    // The CAS column wins; a name is used only where there is no number.
    const query = cas ? { cas: normalizeCas(cas) } : mapping.name === null ? toQuery('') : name ? { name } : null
    return { line: sheet.firstRow + index + (mapping.header ? 1 : 0), cells, query }
  })
  return { headers, rows }
}

export function columnLetter(index: number): string {
  return index < 26 ? String.fromCharCode(65 + index) : columnLetter(Math.floor(index / 26) - 1) + columnLetter(index % 26)
}

export function guessMapping(sheet: Sheet): Mapping {
  const first = sheet.rows[0] ?? []
  const find = (pattern: RegExp) => {
    const index = first.findIndex((cell) => pattern.test(cell))
    return index < 0 ? null : index
  }
  const cas = find(/cas/i)
  const name = find(/name|名称|物質名|物质名/i)
  const header = cas !== null || name !== null
  return { header, cas: header ? cas : 0, name }
}

/** Repeated inputs are looked up once. */
export function uniqueItems(rows: BatchRow[]): ScreenItem[] {
  const items = new Map<string, ScreenItem>()
  for (const { query } of rows) {
    if (query) items.set(queryKey(query), { key: queryKey(query), query })
  }
  return [...items.values()]
}

export class Cancelled extends Error {}

export type Screen = (
  items: ScreenItem[],
  laws: string[],
  asOf: string,
) => Promise<{ outcomes: ScreenOutcome[]; labels: LabelMap }>

export async function runBatch(
  items: ScreenItem[],
  laws: string[],
  asOf: string,
  screen: Screen,
  options: { signal: AbortSignal; onProgress: (done: number, total: number) => void; chunk?: number },
): Promise<{ outcomes: Map<string, ScreenOutcome>; labels: LabelMap }> {
  const { signal, onProgress, chunk = 50 } = options
  const outcomes = new Map<string, ScreenOutcome>()
  const labels: LabelMap = {}
  for (let start = 0; start < items.length; start += chunk) {
    const part = items.slice(start, start + chunk)
    try {
      const answer = await screen(part, laws, asOf)
      answer.outcomes.forEach((o) => outcomes.set(o.key, o))
      Object.assign(labels, answer.labels)
    } catch (error) {
      // One failed request leaves its rows to be run again; the others carry on.
      part.forEach(({ key }) => outcomes.set(key, { key, ok: false, error: 'failed', message: String(error) }))
    }
    // Checked after the answer, so a cancelled run never delivers one.
    if (signal.aborted) throw new Cancelled()
    onProgress(Math.min(start + chunk, items.length), items.length)
  }
  return { outcomes, labels }
}
