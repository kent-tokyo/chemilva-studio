// Reads text and its place out of a received file, inside the browser. Nothing is sent
// anywhere, and nothing found here counts until a person takes it over.
import { unzipSync, strFromU8 } from 'fflate'
import { readAmount } from './amount'
import type { Row } from './model'

export const MAX_FILE_BYTES = 10 * 1024 * 1024
export const MAX_EXPANDED_BYTES = 50 * 1024 * 1024
export const MAX_PAGES = 200
const MAX_LINES = 20_000

export type ExtractProblem = 'tooLarge' | 'expandsTooMuch' | 'tooManyPages' | 'broken' | 'unsupported'

export class ExtractError extends Error {
  readonly code: ExtractProblem
  constructor(code: ExtractProblem) {
    super(code)
    this.code = code
  }
}

/** Where a line stands on a PDF page, as fractions of its width and height from the top left. */
export interface Area {
  page: number
  box: [number, number, number, number]
}

export function areaOf(page: number, [x0, y0, x1, y1]: number[], width: number, height: number): Area {
  const part = (v: number, of: number) => Math.min(1, Math.max(0, v / of))
  return {
    page,
    box: [part(Math.min(x0!, x1!), width), part(Math.min(y0!, y1!), height), part(Math.max(x0!, x1!), width), part(Math.max(y0!, y1!), height)],
  }
}

export interface TextLine {
  location: string
  text: string
  /** Set for lines read from a PDF page, so the place can be shown on it. */
  area?: Area
  /** Set when the file holds structured values, which need no reading of the text. */
  component?: Pick<FoundComponent, 'name' | 'cas' | 'min' | 'max'>
}

export interface FoundComponent {
  name: string
  cas: string
  min: string
  max: string
  location: string
  /** The amount as the file writes it; empty where the file holds structured values. */
  written: string
  /** A person has to decide the amount. */
  unsure: boolean
  basis?: Row['basis']
  /** Engine reason codes a person should see. */
  reasons?: string[]
  /** Position of the source line in the text. */
  line?: number
}

export type FileKind = 'pdf' | 'docx' | 'xlsx' | 'json'

export function kindOf(name: string): FileKind | null {
  const found = /\.(pdf|docx|xlsx|json)$/i.exec(name)
  return found ? (found[1]!.toLowerCase() as FileKind) : null
}

export function isValidCas(cas: string): boolean {
  const match = /^(\d{2,7})-(\d{2})-(\d)$/.exec(cas)
  if (!match) return false
  const digits = [...`${match[1]}${match[2]}`].reverse()
  return digits.reduce((sum, d, i) => sum + Number(d) * (i + 1), 0) % 10 === Number(match[3])
}

/** Opens a zip only if what it declares to expand to stays within the limit. */
function unzip(data: Uint8Array, wanted: (name: string) => boolean) {
  let total = 0
  let over = false
  let files: Record<string, Uint8Array>
  try {
    files = unzipSync(data, {
      filter: (file) => {
        total += file.originalSize
        over ||= total > MAX_EXPANDED_BYTES
        return !over && wanted(file.name)
      },
    })
  } catch {
    throw new ExtractError('broken')
  }
  if (over) throw new ExtractError('expandsTooMuch')
  return files
}

const xmlText = (value: string) =>
  value
    .replace(/<w:tab\/>/g, '\t')
    .replace(/<[^>]*>/g, '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&')

/** Paragraphs and table rows of a Word file, numbered in reading order. */
function docxLines(data: Uint8Array): TextLine[] {
  const xml = unzip(data, (name) => name === 'word/document.xml')['word/document.xml']
  if (!xml) throw new ExtractError('broken')
  const lines: TextLine[] = []
  let table = 0
  let paragraph = 0
  // Tables first as whole units, so the cells of a row stay on one line.
  for (const block of strFromU8(xml).match(/<w:tbl>[\s\S]*?<\/w:tbl>|<w:p[ >][\s\S]*?<\/w:p>/g) ?? []) {
    if (block.startsWith('<w:tbl>')) {
      table += 1
      const rows = block.match(/<w:tr[ >][\s\S]*?<\/w:tr>/g) ?? []
      rows.forEach((row, i) => {
        const cells = (row.match(/<w:tc>[\s\S]*?<\/w:tc>/g) ?? []).map((cell) => xmlText(cell).trim())
        lines.push({ location: `table ${table} row ${i + 1}`, text: cells.join('\t') })
      })
    } else {
      paragraph += 1
      lines.push({ location: `para ${paragraph}`, text: xmlText(block) })
    }
  }
  return lines
}

async function xlsxLines(data: Uint8Array): Promise<TextLine[]> {
  unzip(data, () => false)
  const XLSX = await import('xlsx')
  try {
    const book = XLSX.read(data, { type: 'array', sheetRows: MAX_LINES })
    return book.SheetNames.flatMap((name) => {
      const sheet = book.Sheets[name]!
      if (!sheet['!ref']) return []
      const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, raw: false, blankrows: true, defval: '' })
      const first = XLSX.utils.decode_range(sheet['!ref']).s
      return rows.map((cells, i) => ({
        location: `${name}!${XLSX.utils.encode_cell({ r: first.r + i, c: first.c })}`,
        text: cells.map(String).join('\t'),
      }))
    })
  } catch {
    throw new ExtractError('broken')
  }
}

async function pdfLines(data: Uint8Array): Promise<TextLine[]> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
  if (typeof window !== 'undefined') {
    pdfjs.GlobalWorkerOptions.workerSrc = (await import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url')).default
  }
  let pdf
  try {
    // pdf.js takes the buffer over, so it gets its own copy.
    pdf = await pdfjs.getDocument({ data: data.slice() }).promise
  } catch {
    throw new ExtractError('broken')
  }
  if (pdf.numPages > MAX_PAGES) throw new ExtractError('tooManyPages')
  const lines: TextLine[] = []
  for (let number = 1; number <= pdf.numPages; number += 1) {
    const page = await pdf.getPage(number)
    const view = page.getViewport({ scale: 1 })
    const content = await page.getTextContent()
    // Pieces at the same height are one line, ordered from the left.
    const rows = new Map<number, { x: number; end: number; bottom: number; top: number; text: string }[]>()
    for (const item of content.items) {
      if (!('str' in item) || !item.str.trim()) continue
      const y = Math.round(item.transform[5]! / 3)
      const x = item.transform[4]!
      const bottom = item.transform[5]!
      rows.set(y, [...(rows.get(y) ?? []), { x, end: x + item.width, bottom, top: bottom + item.height, text: item.str }])
    }
    for (const [, pieces] of [...rows].sort(([a], [b]) => b - a)) {
      pieces.sort((a, b) => a.x - b.x)
      const text = pieces.map((p, i) => (i > 0 && p.x - pieces[i - 1]!.end > 8 ? `\t${p.text}` : p.text)).join('')
      const from = view.convertToViewportPoint(pieces[0]!.x, Math.min(...pieces.map((p) => p.bottom)))
      const to = view.convertToViewportPoint(Math.max(...pieces.map((p) => p.end)), Math.max(...pieces.map((p) => p.top)))
      const around = [...from, ...to] as number[]
      lines.push({ location: `p.${number}`, text, area: areaOf(number, around, view.width, view.height) })
    }
  }
  return lines
}

export async function extractLines(data: Uint8Array, kind: Exclude<FileKind, 'json'>): Promise<TextLine[]> {
  if (data.byteLength > MAX_FILE_BYTES) throw new ExtractError('tooLarge')
  const lines = kind === 'pdf' ? await pdfLines(data) : kind === 'docx' ? docxLines(data) : await xlsxLines(data)
  return lines.filter((l) => l.text.trim()).slice(0, MAX_LINES)
}

/** Other identifiers that look like amounts: EC numbers, and numbers in a regulation column. */
const EC_NUMBER = /(?<![\d.-])\d{3}-\d{3}-\d(?![\d-])/g

/** Headings of the composition section and of the one after it, without spaces, in
 * the words chemilva's reader knows for these languages. */
const COMPOSITION = /組成(?:及び|、|・)成分|成分及び組成|composition\/informationoningredients|compositionandinformationoningredients|成分\/组成信息|组成\/成分信息/i
const NEXT_SECTION = /応急措置|応急処置|first-?aidmeasures|急救措施/i

/** Lines of the composition section, or null where no such section holds a CAS number. */
function compositionSection(lines: TextLine[]): Set<number> | null {
  const heading = (words: RegExp, text: string) => {
    const squashed = text.normalize('NFKC').replace(/\s+/g, '')
    return squashed.length <= 90 && words.test(squashed)
  }
  const inside = new Set<number>()
  let open = false
  let held = false
  lines.forEach(({ text }, i) => {
    if (heading(COMPOSITION, text)) open = true
    else if (open && heading(NEXT_SECTION, text)) open = false
    if (open) {
      inside.add(i)
      held ||= /\d{2,7}-\d{2}-\d/.test(text.normalize('NFKC'))
    }
  })
  return held ? inside : null
}

/** "(1)-143" and "2-(8)-319" are Japanese gazette numbers, never amounts. */
const GAZETTE_NUMBER = /(?:\d[^\S\t]*-[^\S\t]*)?\(\d+\)[^\S\t]*-[^\S\t]*\d+/g

/** A line with a valid CAS number proposes a component for each one. */
export function findComponents(lines: TextLine[]): FoundComponent[] {
  const section = compositionSection(lines)
  const gazette = lines.some(({ text }) => /官報|化審|安衛/.test(text))
  return lines.flatMap(({ text, location, component }, index): FoundComponent[] => {
    if (component) return [{ ...component, location, written: '', unsure: false, line: index }]
    const normal = text.normalize('NFKC')
    const numbers = [...normal.matchAll(/(?<![\d-])\d{2,7}-\d{2}-\d(?![\d-])/g)].map((m) => m[0]).filter(isValidCas)
    if (numbers.length === 0) return []
    // Which amount belongs to which of several substances is not decided here.
    if (numbers.length > 1) {
      const written = normal.trim().slice(0, 200)
      return [...new Set(numbers)].map((cas) => ({ name: '', cas, min: '', max: '', location, written, unsure: true, line: index }))
    }
    // A recognised line may be misread, so it is never taken over in bulk.
    const scanned = location.endsWith(' (OCR)')
    const rest = normal
      .replace(numbers[0]!, '\t')
      .replace(EC_NUMBER, '\t')
      .replace(GAZETTE_NUMBER, '\t')
      .replace(/CAS\s*(No\.?|番号|number)?\s*[:：]?/gi, ' ')
    let amount = readAmount(rest, gazette)
    // "45% ~" whose upper bound opens the next line.
    const open = amount.unsure ? /^[^\t]*?[~〜～]/.exec(rest.trimStart())?.[0] : undefined
    const below = lines[index + 1]?.text.normalize('NFKC').trim().split(/\t|\s{2,}/)[0]
    if (open && below && !/\d{2,7}-\d{2}-\d/.test(lines[index + 1]!.text)) {
      const joined = readAmount(`${open} ${below}`)
      if (joined.min && joined.max && joined.min !== joined.max) amount = joined
    }
    const name = amount.written
      .split(' / ')
      .reduce((left, part) => (part ? left.replace(part, '\t') : left), rest)
      .split('\t')
      .map((part) => part.trim())
      .find((part) => /\p{L}/u.test(part))
    // Outside the composition section a number is more often an exposure limit or a
    // test result than what the product holds.
    if (section && !section.has(index)) {
      return [{ name: name ?? '', cas: numbers[0]!, min: '', max: '', written: amount.written.slice(0, 200), unsure: true, location, line: index }]
    }
    return [{ name: name ?? '', cas: numbers[0]!, ...amount, unsure: amount.unsure || scanned, written: amount.written.slice(0, 200), location, line: index }]
  })
}

/** The first line labelled as a product name, offered for the form. */
export function findProductName(lines: TextLine[]): { name: string; location: string } | null {
  for (const { text, location } of lines) {
    const found = /(?:製品名|化学品の名称|商品名|product name|产品名称)\s*[:：\t]\s*([^\t]+)/i.exec(text)
    if (found) return { name: found[1]!.trim().slice(0, 300), location }
  }
  return null
}
