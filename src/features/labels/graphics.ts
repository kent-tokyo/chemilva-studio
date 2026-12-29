// The label's own fonts, so that it does not depend on what the computer has installed.
import '@fontsource-variable/noto-sans-jp'
import '@fontsource-variable/noto-sans-sc'
import JsBarcode from 'jsbarcode'
import qrcode from 'qrcode-generator'
import type { Measure } from '@/lib/label/content'

const files = import.meta.glob('@/assets/ghs/GHS0*.svg', { eager: true, query: '?raw', import: 'default' }) as Record<string, string>

/** Pictograms as data URLs, so an exported SVG carries them with it. */
export const pictogramUrls: Record<string, string> = Object.fromEntries(
  Object.entries(files).map(([path, svg]) => [
    /GHS0\d/.exec(path)![0],
    `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`,
  ]),
)

export const LABEL_FONT = "'Geist Variable', 'Noto Sans JP Variable', 'Noto Sans SC Variable', sans-serif"

let context: CanvasRenderingContext2D | null = null

export const measure: Measure = (text, sizeMm) => {
  context ??= document.createElement('canvas').getContext('2d')!
  context.font = `100px ${LABEL_FONT}`
  return (context.measureText(text).width / 100) * sizeMm
}

qrcode.stringToBytes = (s) => [...new TextEncoder().encode(s)]

/** Dark modules as one path, with the four-module margin a reader needs. */
export function qrPath(value: string): { path: string; size: number } | null {
  try {
    const code = qrcode(0, 'M')
    code.addData(value, 'Byte')
    code.make()
    const count = code.getModuleCount()
    let path = ''
    for (let row = 0; row < count; row += 1) {
      for (let column = 0; column < count; column += 1) {
        if (code.isDark(row, column)) path += `M${column + 4} ${row + 4}h1v1h-1z`
      }
    }
    return { path, size: count + 8 }
  } catch {
    return null
  }
}

/** Code 128 bars, with its margin of ten modules on each side. */
export function barcodePath(value: string): { path: string; width: number } | null {
  if (!/^[ -~]+$/.test(value)) return null
  const target: { encodings?: { data: string }[] } = {}
  JsBarcode(target, value, { format: 'CODE128' })
  const bits = (target.encodings ?? []).map((e) => e.data).join('')
  let path = ''
  for (let i = 0; i < bits.length; i += 1) if (bits[i] === '1') path += `M${i + 10} 0h1v1h-1z`
  return { path, width: bits.length + 20 }
}
