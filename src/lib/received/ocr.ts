// Recognises the text of a scanned PDF in this browser. What it returns is a guess at the
// page: every line is marked, and nothing from it counts until a person checks it.
import { areaOf, ExtractError, type TextLine } from './extract'

export const MAX_OCR_PAGES = 20
export const OCR_MARK = ' (OCR)'
export const ocrLanguages = ['jpn', 'chi_sim', 'eng'] as const
export type OcrLanguage = (typeof ocrLanguages)[number]

const CJK = '[\\u3000-\\u30ff\\u3400-\\u9fff\\uff00-\\uffef]'
/** Recognition puts spaces between Japanese and Chinese characters; they are not in the text. */
export const joinCjk = (text: string) => text.replace(new RegExp(`(?<=${CJK}) +(?=${CJK})`, 'g'), '')

export async function ocrPdf(data: Uint8Array, language: OcrLanguage, progress: (page: number, pages: number) => void) {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
  pdfjs.GlobalWorkerOptions.workerSrc = (await import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url')).default
  const pdf = await pdfjs.getDocument({ data: data.slice() }).promise.catch(() => {
    throw new ExtractError('broken')
  })
  if (pdf.numPages > MAX_OCR_PAGES) throw new ExtractError('tooManyPages')
  const { createWorker } = await import('tesseract.js')
  const base = `${location.origin}${import.meta.env.BASE_URL}ocr`
  const worker = await createWorker(language === 'eng' ? ['eng'] : [language, 'eng'], 1, {
    workerPath: `${base}/worker.min.js`,
    corePath: base,
    langPath: base,
    // The content security policy allows workers from this site only.
    workerBlobURL: false,
    cacheMethod: 'none',
  })
  try {
    const lines: TextLine[] = []
    for (let number = 1; number <= pdf.numPages; number += 1) {
      progress(number, pdf.numPages)
      const page = await pdf.getPage(number)
      const natural = page.getViewport({ scale: 1 })
      // About 200 dots per inch, held down for very large pages.
      const scale = Math.min(2.8, 3000 / Math.max(natural.width, natural.height))
      const viewport = page.getViewport({ scale })
      const canvas = document.createElement('canvas')
      canvas.width = Math.ceil(viewport.width)
      canvas.height = Math.ceil(viewport.height)
      await page.render({ canvas, viewport }).promise
      const { data: found } = await worker.recognize(canvas, {}, { blocks: true })
      for (const line of (found.blocks ?? []).flatMap((b) => b.paragraphs).flatMap((p) => p.lines)) {
        const text = line.text.trim()
        const { x0, y0, x1, y1 } = line.bbox
        if (text) {
          lines.push({ location: `p.${number}${OCR_MARK}`, text: joinCjk(text), area: areaOf(number, [x0, y0, x1, y1], canvas.width, canvas.height) })
        }
      }
    }
    return lines
  } finally {
    await worker.terminate()
  }
}
