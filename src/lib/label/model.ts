// A label: elements placed on a paper of a given size, in millimetres.
import { z } from 'zod'

export const elementKinds = [
  'product', 'signal', 'pictograms', 'hazard', 'precaution', 'company', 'text', 'logo', 'qr', 'barcode',
] as const
export type ElementKind = (typeof elementKinds)[number]

const mm = z.number().finite().min(-2000).max(2000)

export const elementSchema = z.strictObject({
  id: z.string().max(100),
  kind: z.enum(elementKinds),
  x: mm,
  y: mm,
  w: mm.positive(),
  h: mm.positive(),
  /** Font size in mm. */
  size: z.number().min(0.5).max(100),
  locked: z.boolean(),
  /**
   * What a person typed in place of the value taken from the SDS; null follows the SDS.
   * For pictograms, the codes separated by spaces.
   */
  text: z.string().max(5000).nullable(),
})
export type LabelElement = z.infer<typeof elementSchema>

export const paperSchema = z.strictObject({ w: z.number().min(10).max(600), h: z.number().min(10).max(600) })
export type Paper = z.infer<typeof paperSchema>

export const papers = [
  { id: '50x80', w: 50, h: 80 },
  { id: '100x70', w: 100, h: 70 },
  { id: 'A6', w: 105, h: 148 },
] as const

/** Elements placed to fit any paper, as a start. */
export function defaultElements({ w, h }: Paper): LabelElement[] {
  const m = Math.max(2, Math.round(Math.min(w, h) * 0.04))
  const inner = w - 2 * m
  const size = Math.round(Math.max(1.8, Math.min(w, h) / 36) * 10) / 10
  const picture = Math.min(18, inner / 3)
  let y = m
  const at = (kind: ElementKind, height: number, font = size, width = inner, x = m): LabelElement => {
    const element = { id: kind, kind, x, y, w: round(width), h: round(height), size: round(font), locked: false, text: null }
    y = round(y + height + 1)
    return element
  }
  const elements = [at('product', size * 3, size * 1.4), at('pictograms', picture), at('signal', size * 2, size * 1.6)]
  // The bottom row keeps four lines of company details and a code a reader can take.
  const bottom = Math.max(11, size * 1.2 * 4 + 0.5)
  const rest = h - m - bottom - y - 2
  elements.push(at('hazard', rest * 0.38), at('precaution', rest * 0.62))
  y = h - m - bottom
  elements.push(at('company', bottom, size, inner - bottom - 1))
  elements.push({ id: 'qr', kind: 'qr', x: round(w - m - bottom), y: round(h - m - bottom), w: round(bottom), h: round(bottom), size, locked: false, text: null })
  return elements
}

export const round = (value: number) => Math.round(value * 10) / 10

export type Alignment = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom'

/** Aligns an element to the paper. */
export function align(element: LabelElement, paper: Paper, to: Alignment): LabelElement {
  if (element.locked) return element
  const x = to === 'left' ? 0 : to === 'center' ? (paper.w - element.w) / 2 : to === 'right' ? paper.w - element.w : element.x
  const y = to === 'top' ? 0 : to === 'middle' ? (paper.h - element.h) / 2 : to === 'bottom' ? paper.h - element.h : element.y
  return { ...element, x: round(x), y: round(y) }
}

/** Where each copy goes on an A4 sheet. */
export interface Sheet {
  marginX: number
  marginY: number
  pitchX: number
  pitchY: number
  /** 1 is the first position, to reuse a partly used sheet. */
  start: number
  count: number
}
export const A4: Paper = { w: 210, h: 297 }

export function impose(paper: Paper, sheet: Sheet): { columns: number; rows: number; pages: { x: number; y: number }[][] } {
  const fit = (total: number, margin: number, size: number, pitch: number) =>
    pitch < size || margin < 0 || margin + size > total ? 0 : Math.floor((total - margin - size) / pitch + 1e-9) + 1
  const columns = fit(A4.w, sheet.marginX, paper.w, sheet.pitchX)
  const rows = fit(A4.h, sheet.marginY, paper.h, sheet.pitchY)
  const per = columns * rows
  const pages: { x: number; y: number }[][] = []
  if (per === 0 || sheet.start < 1 || sheet.start > per || sheet.count < 1) return { columns, rows, pages }
  for (let i = 0; i < Math.min(sheet.count, 1000); i += 1) {
    const slot = sheet.start - 1 + i
    const at = slot % per
    ;(pages[Math.floor(slot / per)] ??= []).push({
      x: round(sheet.marginX + (at % columns) * sheet.pitchX),
      y: round(sheet.marginY + Math.floor(at / columns) * sheet.pitchY),
    })
  }
  return { columns, rows, pages }
}
