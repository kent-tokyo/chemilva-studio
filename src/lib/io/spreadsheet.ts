import { decodeText, parseDelimited } from './csv'

export const MAX_FILE_BYTES = 5 * 1024 * 1024
export const MAX_ROWS = 10_000

export interface Sheet {
  name: string
  rows: string[][]
  /** Line number of the first row in the source. */
  firstRow: number
}

export type TableErrorCode = 'tooLarge' | 'tooManyRows' | 'unreadable' | 'emptyTable'

export class TableError extends Error {
  readonly code: TableErrorCode
  constructor(code: TableErrorCode) {
    super(code)
    this.code = code
  }
}

function checked(sheets: Sheet[]): Sheet[] {
  const trimmed = sheets.map((sheet) => {
    const rows = [...sheet.rows]
    // Blank lines at the end are not input; blank lines between rows are.
    while (rows.length > 0 && rows.at(-1)!.every((cell) => cell.trim() === '')) rows.pop()
    return { ...sheet, rows }
  })
  const filled = trimmed.filter((sheet) => sheet.rows.length > 0)
  if (filled.length === 0) throw new TableError('emptyTable')
  if (filled.some((sheet) => sheet.rows.length > MAX_ROWS + 1)) throw new TableError('tooManyRows')
  return filled
}

export function readPasted(text: string): Sheet[] {
  if (text.length > MAX_FILE_BYTES) throw new TableError('tooLarge')
  return checked([{ name: '', firstRow: 1, rows: parseDelimited(text, text.includes('\t') ? '\t' : ',') }])
}

export async function readFile(file: File): Promise<Sheet[]> {
  if (file.size > MAX_FILE_BYTES) throw new TableError('tooLarge')
  const buffer = await file.arrayBuffer()
  if (!/\.xlsx$/i.test(file.name)) {
    const delimiter = /\.tsv$/i.test(file.name) ? '\t' : ','
    return checked([{ name: '', firstRow: 1, rows: parseDelimited(decodeText(buffer), delimiter) }])
  }
  const XLSX = await import('xlsx')
  let sheets: Sheet[]
  try {
    // An .xlsx file is a ZIP; SheetJS would otherwise read any bytes as text.
    const head = new Uint8Array(buffer.slice(0, 2))
    if (head[0] !== 0x50 || head[1] !== 0x4b) throw new Error('not a zip')
    const book = XLSX.read(buffer, { type: 'array', sheetRows: MAX_ROWS + 2 })
    sheets = book.SheetNames.map((name) => {
      const sheet = book.Sheets[name]!
      return {
        name,
        firstRow: sheet['!ref'] ? XLSX.utils.decode_range(sheet['!ref']).s.r + 1 : 1,
        rows: XLSX.utils
          .sheet_to_json<unknown[]>(sheet, { header: 1, raw: false, defval: '', blankrows: true })
          .map((row) => row.map(String)),
      }
    })
  } catch {
    throw new TableError('unreadable')
  }
  return checked(sheets)
}

/** Text cells are stored as text, so nothing is evaluated as a formula. */
export async function toXlsx(rows: (string | number)[][]): Promise<ArrayBuffer> {
  const XLSX = await import('xlsx')
  const book = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(rows), 'results')
  return XLSX.write(book, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer
}
