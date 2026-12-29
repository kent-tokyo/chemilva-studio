// What a label says, taken from one version of an SDS. Nothing is derived or classified
// here: what the document does not record stays empty.
import { z } from 'zod'
import type { SdsDocument } from '@/lib/sds/model'
import type { ElementKind, LabelElement, Paper } from './model'

const statement = z.looseObject({ code: z.string(), text: z.string() })
const ghsSchema = z.looseObject({
  subject: z.looseObject({ kind: z.string() }),
  record: z.looseObject({
    classifications: z.array(
      z.looseObject({
        hazard_statements: z.array(statement).optional(),
        precautionary_statements: z.array(statement).optional(),
        pictograms: z.array(z.string()).optional(),
        signal_words: z.array(z.string()).optional(),
      }),
    ),
  }),
})

export interface LabelContent {
  product: string
  signal: string
  pictograms: string[]
  hazard: string
  precaution: string
  company: string
}

const unique = (values: string[]) => [...new Set(values)]

export function contentOf(document: SdsDocument): LabelContent {
  // Only records about the product itself; a component's classification is not the product's.
  const found = document.ghs.flatMap((entry) => {
    const parsed = ghsSchema.safeParse(entry)
    return parsed.success && parsed.data.subject.kind === 'product' ? parsed.data.record.classifications : []
  })
  const lines = (key: 'hazard_statements' | 'precautionary_statements') =>
    unique(found.flatMap((c) => (c[key] ?? []).map((s) => `${s.code} ${s.text}`))).join('\n')
  const { supplier } = document
  return {
    product: document.product.name,
    // Two different signal words are shown as they are; choosing one is a person's decision.
    signal: unique(found.flatMap((c) => c.signal_words ?? [])).join(' / '),
    pictograms: unique(found.flatMap((c) => c.pictograms ?? []))
      .filter((code) => /^GHS0[1-9]$/.test(code))
      .sort(),
    hazard: lines('hazard_statements'),
    precaution: lines('precautionary_statements'),
    company: [supplier.name, supplier.address, supplier.contact, supplier.emergency_contact].filter(Boolean).join('\n'),
  }
}

const bound: Partial<Record<ElementKind, keyof LabelContent>> = {
  product: 'product',
  signal: 'signal',
  pictograms: 'pictograms',
  hazard: 'hazard',
  precaution: 'precaution',
  company: 'company',
}

/** The value taken from the SDS, or the default for elements that are not bound to it. */
export function sourceValue(element: LabelElement, content: LabelContent, document: SdsDocument): string {
  const key = bound[element.kind]
  if (key === 'pictograms') return content.pictograms.join(' ')
  if (key) return content[key] as string
  // Only what identifies the document: no composition goes into a code by default.
  if (element.kind === 'qr') return [document.product.name, document.product.id, `SDS ${document.revision}`].filter(Boolean).join('\n')
  if (element.kind === 'barcode') return document.product.id
  return ''
}

export const valueOf = (element: LabelElement, content: LabelContent, document: SdsDocument) =>
  element.text ?? sourceValue(element, content, document)

export const pictogramsOf = (value: string) => value.split(/\s+/).filter((code) => /^GHS0[1-9]$/.test(code))

export type Measure = (text: string, sizeMm: number) => number

/** Breaks text to a width: at spaces for words, anywhere between CJK characters. */
export function wrap(text: string, width: number, size: number, measure: Measure): string[] {
  return text.split('\n').flatMap((paragraph) => {
    const lines: string[] = []
    let line = ''
    for (const token of paragraph.match(/[\u3000-\u9fff\uac00-\ud7af\uff00-\uffef]|[^\s\u3000-\u9fff\uac00-\ud7af\uff00-\uffef]+|\s+/g) ?? []) {
      if (measure(line + token, size) <= width || !line.trim()) line += token
      else {
        lines.push(line.trimEnd())
        line = token.trimStart()
      }
      // A single word longer than the line is cut where it has to be.
      while (measure(line, size) > width && line.length > 1) {
        let end = line.length - 1
        while (end > 1 && measure(line.slice(0, end), size) > width) end -= 1
        lines.push(line.slice(0, end))
        line = line.slice(end)
      }
    }
    lines.push(line.trimEnd())
    return lines
  })
}

export const LINE_HEIGHT = 1.2
export const textKinds: ElementKind[] = ['product', 'signal', 'hazard', 'precaution', 'company', 'text']

export type Warning =
  | { code: 'outside' | 'cut' | 'differs' | 'codeTooSmall' | 'badCode'; element: ElementKind; id: string }
  | { code: 'overlap'; element: ElementKind; id: string; other: ElementKind }
  | { code: 'missing'; element: ElementKind; id: string }

export function warningsOf(
  elements: LabelElement[],
  paper: Paper,
  document: SdsDocument,
  measure: Measure,
): Warning[] {
  const content = contentOf(document)
  const warnings: Warning[] = []
  elements.forEach((element, i) => {
    const { x, y, w, h, kind, id, size } = element
    const value = valueOf(element, content, document)
    const note = (code: 'outside' | 'cut' | 'differs' | 'codeTooSmall' | 'badCode') => warnings.push({ code, element: kind, id })
    if (x < 0 || y < 0 || x + w > paper.w + 0.05 || y + h > paper.h + 0.05) note('outside')
    if (textKinds.includes(kind) && value && wrap(value, w, size, measure).length * size * LINE_HEIGHT > h + 0.05) note('cut')
    if (element.text !== null && bound[kind] && element.text !== sourceValue(element, content, document)) note('differs')
    if (kind === 'qr' && value && Math.min(w, h) < 10) note('codeTooSmall')
    // Code 128 as used here carries printable ASCII only.
    if (kind === 'barcode' && value && !/^[ -~]+$/.test(value)) note('badCode')
    for (const other of elements.slice(i + 1)) {
      if (x < other.x + other.w - 0.05 && other.x < x + w - 0.05 && y < other.y + other.h - 0.05 && other.y < y + h - 0.05) {
        warnings.push({ code: 'overlap', element: kind, id, other: other.kind })
      }
    }
  })
  for (const [kind, key] of Object.entries(bound) as [ElementKind, keyof LabelContent][]) {
    const has = content[key].length > 0
    if (has && !elements.some((e) => e.kind === kind)) warnings.push({ code: 'missing', element: kind, id: kind })
  }
  return warnings
}
