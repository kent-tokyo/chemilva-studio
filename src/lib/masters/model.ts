import type { CustomMaster, CustomRecord, FieldType, MasterField } from '@/lib/db/db'

export const fieldTypes = ['text', 'number', 'date'] as const satisfies readonly FieldType[]
export const MAX_FIELDS = 30
export const MAX_TEXT = 1000

export type ValueError = 'tooLong' | 'notNumber' | 'notDate'

/** The value as it is stored, or why it cannot be. Blank is always allowed. */
export function normalizeValue(type: FieldType, input: string): { value: string } | { error: ValueError } {
  if (type === 'text') {
    const value = input.trim()
    return value.length > MAX_TEXT ? { error: 'tooLong' } : { value }
  }
  const text = input.normalize('NFKC').replace('−', '-').trim()
  if (text === '') return { value: '' }
  if (type === 'number') {
    // "1,234" is grouping; "1,5" could be a decimal comma, so it is refused.
    const plain = /^[+-]?\d{1,3}(,\d{3})+(\.\d+)?$/.test(text) ? text.replaceAll(',', '') : text
    return plain.length <= 30 && /^[+-]?\d+(\.\d+)?$/.test(plain) ? { value: plain } : { error: 'notNumber' }
  }
  const match = text.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/)
  if (!match) return { error: 'notDate' }
  const value = `${match[1]}-${match[2]!.padStart(2, '0')}-${match[3]!.padStart(2, '0')}`
  const date = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value) ? { value } : { error: 'notDate' }
}

export const activeFields = (master: CustomMaster): MasterField[] => master.fields.filter((f) => !f.hidden)

/** Names are compared the way a person reads them. */
export const nameKey = (name: string) => name.normalize('NFKC').trim().toLowerCase()

export interface ImportedRecord {
  code: string
  name: string
  /** Only the fields that have a column in the file. */
  values: Record<string, string>
}

export type ImportErrorCode =
  | ValueError
  | 'missingColumn'
  | 'unknownColumn'
  | 'duplicateColumn'
  | 'codeRequired'
  | 'nameRequired'
  | 'duplicateCode'

export interface ImportPlan {
  records: ImportedRecord[]
  added: number
  updated: number
  errors: { row: number; column: string; code: ImportErrorCode }[]
}

/** Checks a whole table against a master. The first row holds the column names; codes decide what is updated. */
export function planImport(
  table: { rows: string[][]; firstRow: number },
  master: CustomMaster,
  existing: CustomRecord[],
  labels: { code: string[]; name: string[] },
): ImportPlan {
  const plan: ImportPlan = { records: [], added: 0, updated: 0, errors: [] }
  const targets = new Map<string, 'code' | 'name' | MasterField>()
  for (const field of activeFields(master)) targets.set(nameKey(field.name), field)
  for (const label of labels.code) targets.set(nameKey(label), 'code')
  for (const label of labels.name) targets.set(nameKey(label), 'name')

  const header = table.rows[0] ?? []
  const columns = header.map((title) => targets.get(nameKey(title)))
  header.forEach((title, i) => {
    const column = columns[i]
    if (!column && title.trim()) plan.errors.push({ row: table.firstRow, column: title, code: 'unknownColumn' })
    if (column && columns.indexOf(column) !== i) plan.errors.push({ row: table.firstRow, column: title, code: 'duplicateColumn' })
  })
  for (const required of ['code', 'name'] as const) {
    if (!columns.includes(required)) plan.errors.push({ row: table.firstRow, column: labels[required][0]!, code: 'missingColumn' })
  }
  if (plan.errors.length > 0) return plan

  const known = new Set(existing.map((r) => r.code))
  const seen = new Set<string>()
  table.rows.slice(1).forEach((cells, index) => {
    if (cells.every((cell) => cell.trim() === '')) return
    const row = table.firstRow + index + 1
    const record: ImportedRecord = { code: '', name: '', values: {} }
    columns.forEach((column, i) => {
      if (!column) return
      // The CSV export puts ' before text a spreadsheet would run as a formula.
      const text = (cells[i] ?? '').replace(/^'(?=[=+\-@])/, '')
      const title = header[i]!
      if (column === 'code' || column === 'name') {
        record[column] = text.trim()
        if (!record[column]) plan.errors.push({ row, column: title, code: `${column}Required` })
        else if (record[column].length > (column === 'code' ? 100 : 300)) plan.errors.push({ row, column: title, code: 'tooLong' })
        return
      }
      const result = normalizeValue(column.type, text)
      if ('error' in result) plan.errors.push({ row, column: title, code: result.error })
      else record.values[column.id] = result.value
    })
    if (record.code && seen.has(record.code)) {
      plan.errors.push({ row, column: header[columns.indexOf('code')]!, code: 'duplicateCode' })
    }
    seen.add(record.code)
    if (known.has(record.code)) plan.updated += 1
    else plan.added += 1
    plan.records.push(record)
  })
  return plan
}

/** The table that planImport reads back. */
export function exportRecords(master: CustomMaster, records: CustomRecord[], labels: { code: string; name: string }): string[][] {
  const fields = activeFields(master)
  return [
    [labels.code, labels.name, ...fields.map((f) => f.name)],
    ...records.map((r) => [r.code, r.name, ...fields.map((f) => r.values[f.id] ?? '')]),
  ]
}
