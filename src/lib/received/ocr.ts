// Recognises the text of a scanned PDF in this browser. What it returns is a guess at the
// page: every line is marked, and nothing from it counts until a person checks it.
import { version } from '@kent-tokyo/mojifolia/package.json'
import { areaOf, ExtractError, type TextLine } from './extract'
import type { OcrAnswer, OcrModels, OcrPage, RecognisedBox } from './ocr.worker'

export const MAX_OCR_PAGES = 20
export const OCR_MARK = ' (OCR)'
export const ocrLanguages = ['jpn', 'chi_sim', 'eng'] as const
export type OcrLanguage = (typeof ocrLanguages)[number]
/** One model reads all three; the setting only chooses between Japanese and Chinese forms. */
const SETTING = { jpn: 'ja', chi_sim: 'zh-Hans', eng: 'ja' } as const

const CJK = /[\u3000-\u30ff\u3400-\u9fff\uff00-\uffef]/

/** Boxes side by side, such as the cells of a table row, become one line. A gap wider than
 * the letters are high starts a new cell. */
export function joinRows(boxes: RecognisedBox[]): { text: string; box: [number, number, number, number] }[] {
  const pieces = boxes
    .filter((b) => b.text.trim() && b.quad.length > 0)
    .map(({ text, quad }) => {
      const [xs, ys] = [quad.map((p) => p.x), quad.map((p) => p.y)]
      const [top, bottom] = [Math.min(...ys), Math.max(...ys)]
      return { text: text.trim(), left: Math.min(...xs), right: Math.max(...xs), top, bottom, middle: (top + bottom) / 2, height: bottom - top }
    })
    .sort((a, b) => a.middle - b.middle)
  const rows: (typeof pieces)[] = []
  for (const piece of pieces) {
    // Measured from the first piece, so that a slope cannot chain one row into the next.
    const first = rows.at(-1)?.[0]
    if (first && piece.middle - first.middle < Math.min(piece.height, first.height) / 2) rows.at(-1)!.push(piece)
    else rows.push([piece])
  }
  return rows.map((row) => {
    row.sort((a, b) => a.left - b.left)
    const text = row.reduce((left, piece, i) => {
      const before = row[i - 1]
      if (!before) return piece.text
      const apart = piece.left - before.right > Math.max(piece.height, before.height)
      const joined = CJK.test(before.text.at(-1)!) && CJK.test(piece.text[0]!)
      return left + (apart ? '\t' : joined ? '' : ' ') + piece.text
    }, '')
    return {
      text,
      box: [row[0]!.left, Math.min(...row.map((p) => p.top)), Math.max(...row.map((p) => p.right)), Math.max(...row.map((p) => p.bottom))],
    }
  })
}

async function loadModels(): Promise<OcrModels> {
  const base = `${location.origin}${import.meta.env.BASE_URL}ocr/${version}`
  const get = async (path: string) => {
    const response = await fetch(`${base}/${path}`)
    if (!response.ok) throw new Error(`Not fetched: ${path}`)
    return response
  }
  const [module, manifest, paths] = await Promise.all([
    get('mojifolia_bg.wasm').then(async (r) => WebAssembly.compile(await r.arrayBuffer())),
    get('models/manifest.toml').then((r) => r.text()),
    get('models/files.json').then((r) => r.json() as Promise<string[]>),
  ])
  const files = await Promise.all(paths.map(async (path) => ({ path, bytes: new Uint8Array(await (await get(`models/${path}`)).arrayBuffer()) })))
  return { script: `${base}/mojifolia.js`, module, manifest, files }
}

/** Each reader holds up to 360 MB, so there are few, and one on a phone or tablet. */
function readersFor(pages: number): number {
  if (matchMedia('(pointer: coarse)').matches) return 1
  return Math.max(1, Math.min(3, pages, (navigator.hardwareConcurrency || 2) - 1))
}

function recognise(worker: Worker, page: OcrPage): Promise<RecognisedBox[]> {
  return new Promise((resolve, reject) => {
    worker.onmessage = ({ data }: MessageEvent<OcrAnswer>) => ('boxes' in data ? resolve(data.boxes) : reject(new Error(data.error)))
    worker.onerror = (event) => reject(new Error(event.message))
    worker.postMessage(page, [page.data.buffer])
  })
}

export async function ocrPdf(data: Uint8Array, language: OcrLanguage, progress: (page: number, pages: number) => void) {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
  pdfjs.GlobalWorkerOptions.workerSrc = (await import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url')).default
  const pdf = await pdfjs.getDocument({ data: data.slice() }).promise.catch(() => {
    throw new ExtractError('broken')
  })
  const pages = pdf.numPages
  if (pages > MAX_OCR_PAGES) throw new ExtractError('tooManyPages')
  progress(1, pages)

  const draw = async (number: number): Promise<OcrPage> => {
    const page = await pdf.getPage(number)
    const natural = page.getViewport({ scale: 1 })
    // About 200 dots per inch, held down for very large pages.
    const scale = Math.min(2.8, 3000 / Math.max(natural.width, natural.height))
    const viewport = page.getViewport({ scale })
    const canvas = document.createElement('canvas')
    canvas.width = Math.ceil(viewport.width)
    canvas.height = Math.ceil(viewport.height)
    await page.render({ canvas, viewport }).promise
    const { width, height, data } = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height)
    return { width, height, data, language: SETTING[language] }
  }

  const models = await loadModels()
  const workers = Array.from({ length: readersFor(pages) }, () => new Worker(new URL('./ocr.worker.ts', import.meta.url), { type: 'module' }))
  try {
    const found: TextLine[][] = []
    let next = 1
    let done = 0
    await Promise.all(
      workers.map(async (worker) => {
        worker.postMessage(models)
        while (next <= pages) {
          const number = next++
          const page = await draw(number)
          const { width, height } = page
          found[number] = joinRows(await recognise(worker, page)).map(({ text, box }) => ({
            location: `p.${number}${OCR_MARK}`,
            text,
            area: areaOf(number, box, width, height),
          }))
          done += 1
          progress(Math.min(done + 1, pages), pages)
        }
      }),
    )
    return found.flat()
  } finally {
    for (const worker of workers) worker.terminate()
  }
}
