import init, { regulatory_label, regulatory_lookup_json } from '@kent-tokyo/chemilva'
import wasmUrl from '@kent-tokyo/chemilva/chemilva_wasm_bg.wasm?url'
import { lookupSchema, type EngineRequest, type EngineResponse, type Labels } from './schema'

let ready: Promise<unknown> | undefined

function labels(code: string): Labels {
  const label = (lang: string) => regulatory_label(code, lang) ?? code
  return { en: label('en'), ja: label('ja'), 'zh-CN': label('zh-cn') }
}

self.onmessage = async (event: MessageEvent<EngineRequest>) => {
  const { id, query, jurisdiction, asOf } = event.data
  let response: EngineResponse
  try {
    ready ??= init({ module_or_path: wasmUrl })
    await ready
    const json = regulatory_lookup_json(JSON.stringify(query), jurisdiction, asOf)
    const result = lookupSchema.parse(JSON.parse(json))
    response = { id, ok: true, json, statusLabels: labels(result.status), reasonLabels: result.reasons.map(labels) }
  } catch (error) {
    ready = undefined
    response = { id, ok: false, message: String(error) }
  }
  self.postMessage(response)
}
