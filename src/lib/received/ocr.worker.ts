// Recognises one page at a time with mojifolia. The main thread loads the files once and
// hands them to every worker.
import type { Recognizer } from '@kent-tokyo/mojifolia'

export interface OcrModels {
  script: string
  module: WebAssembly.Module
  manifest: string
  files: { path: string; bytes: Uint8Array<ArrayBuffer> }[]
}
export interface OcrPage {
  width: number
  height: number
  data: Uint8ClampedArray<ArrayBuffer>
  language: string
}
export interface RecognisedBox {
  text: string
  quad: { x: number; y: number }[]
}
export type OcrAnswer = { boxes: RecognisedBox[] } | { error: string }

let recognizer: Promise<Recognizer> | undefined

async function load({ script, module, manifest, files }: OcrModels): Promise<Recognizer> {
  const library = (await import(/* @vite-ignore */ script)) as typeof import('@kent-tokyo/mojifolia')
  await library.default({ module_or_path: module })
  const held = new library.ModelFiles()
  for (const { path, bytes } of files) held.add(path, bytes)
  return new library.Recognizer(manifest, held)
}

self.onmessage = async ({ data }: MessageEvent<OcrModels | OcrPage>) => {
  if ('module' in data) {
    recognizer = load(data)
    // Reported with the page that needs it.
    recognizer.catch(() => undefined)
    return
  }
  let answer: OcrAnswer
  try {
    const pixels = new Uint8Array(data.data.buffer)
    const page = JSON.parse((await recognizer!).recognize(data.width, data.height, pixels, data.language)) as { lines: RecognisedBox[] }
    answer = { boxes: page.lines.map(({ text, quad }) => ({ text, quad })) }
  } catch (error) {
    answer = { error: String(error) }
  }
  self.postMessage(answer)
}
