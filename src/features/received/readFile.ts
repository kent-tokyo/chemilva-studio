import { sdsFromMhlw, sdsRoundtrip } from '@/lib/engine/client'
import { ExtractError, extractLines, kindOf, MAX_FILE_BYTES, type TextLine } from '@/lib/received/extract'
import { documentSchema, type SdsDocument } from '@/lib/sds/model'

export interface ReadResult {
  lines: TextLine[]
  productName: string
  issuedOn: string
}

const linesOf = (document: SdsDocument): TextLine[] =>
  document.composition.components.map((c, i) => ({
    location: `component ${i + 1}`,
    text: `${c.name}\t${c.cas ?? ''}\t${c.concentration.min}-${c.concentration.max}%`,
    component: { name: c.name, cas: c.cas ?? '', min: String(c.concentration.min), max: String(c.concentration.max) },
  }))

/** Text and places from any accepted file. A PDF without text gives no lines. */
export async function readFile(name: string, data: ArrayBuffer): Promise<ReadResult> {
  const kind = kindOf(name)
  if (!kind) throw new ExtractError('unsupported')
  if (data.byteLength > MAX_FILE_BYTES) throw new ExtractError('tooLarge')
  if (kind !== 'json') return { lines: await extractLines(new Uint8Array(data), kind), productName: '', issuedOn: '' }

  const text = new TextDecoder().decode(data)
  // The engine reads both formats; neither is guessed at here.
  let answer = await sdsRoundtrip(text)
  let value = answer.ok ? answer.value : undefined
  if (!answer.ok) {
    const mhlw = await sdsFromMhlw(text)
    if (mhlw.ok) value = mhlw.value.document
    answer = mhlw.ok ? { ok: true, value } : answer
  }
  const parsed = documentSchema.safeParse(value)
  if (!answer.ok || !parsed.success) throw new ExtractError('broken')
  return { lines: linesOf(parsed.data), productName: parsed.data.product.name, issuedOn: parsed.data.issued_on }
}
