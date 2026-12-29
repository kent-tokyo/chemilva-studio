// What a person confirmed from a document another company made. The original is kept as
// received; these rows are the only values that can reach a material.
import { z } from 'zod'
import { isValidCas } from './extract'
import { emptyDocument, type SdsDocument } from '@/lib/sds/model'
import { bases, DECIMAL_AMOUNT } from '@/lib/composition/model'

export const rowSchema = z.strictObject({
  id: z.string().max(100),
  name: z.string().max(300),
  cas: z.string().max(20),
  /** Entered text; both empty means the amount is not disclosed. */
  min: z.string().max(30),
  max: z.string().max(30),
  basis: z.enum(bases),
  /** Page, cell or paragraph of the original. */
  location: z.string().max(100),
  /** The amount as the original writes it, such as "< 1 %". */
  written: z.string().max(200).optional(),
})
export type Row = z.infer<typeof rowSchema>

export type RowError = 'noName' | 'cas' | 'amount' | 'halfRange' | 'reversed'

export function rowError(row: Row): RowError | null {
  if (!row.name.trim() && !row.cas.trim()) return 'noName'
  if (row.cas.trim() && !isValidCas(row.cas.trim())) return 'cas'
  if ((row.min === '') !== (row.max === '')) return 'halfRange'
  if (row.min === '') return null
  if (![row.min, row.max].every((v) => DECIMAL_AMOUNT.test(v) && Number(v) <= 100)) return 'amount'
  return Number(row.min) > Number(row.max) ? 'reversed' : null
}

/** The identity two versions are matched by: the CAS number, else the name. */
export const rowKey = (row: Row) => row.cas.trim() || `name:${row.name.trim()}`

/** Keys made unique, so a substance listed twice stays two rows. */
export function keyedRows(rows: Row[]): [string, Row][] {
  const seen = new Map<string, number>()
  return rows.map((row) => {
    const key = rowKey(row)
    const n = (seen.get(key) ?? 0) + 1
    seen.set(key, n)
    return [n === 1 ? key : `${key}#${n}`, row]
  })
}

/**
 * The rows as an SDS document, for the engine's comparison. A row without a numeric
 * amount cannot be put into one; its key is returned as not comparable.
 */
export function comparisonDocument(rows: Row[], name: string, code: string): { document: SdsDocument; skipped: string[] } {
  const document = emptyDocument(code || 'received', 'ja', 'JP', '2000-01-01')
  document.product = { id: code, name, cas: null, recommended_uses: '' }
  const skipped: string[] = []
  for (const [key, row] of keyedRows(rows)) {
    if (row.min === '') skipped.push(key)
    else {
      document.composition.components.push({
        id: key,
        name: row.name.trim() || row.cas,
        cas: row.cas.trim() || null,
        identity_note: '',
        concentration: { min: Number(row.min), max: Number(row.max), basis: row.basis },
        references: [],
      })
    }
  }
  return { document, skipped }
}
