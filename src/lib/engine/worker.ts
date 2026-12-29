import init, { regulatory_lookup_json } from '@kent-tokyo/chemilva'
import wasmUrl from '@kent-tokyo/chemilva/chemilva_wasm_bg.wasm?url'
import { lookupSchema, type EngineRequest, type EngineResponse } from './schema'
import { availableLaws, labelsFor, screenItems } from './screen'

let ready: Promise<unknown> | undefined

function run(request: EngineRequest): { data: unknown; codes: string[] } {
  switch (request.type) {
    case 'laws': {
      const laws = availableLaws()
      return { data: laws, codes: laws }
    }
    case 'lookup': {
      const json = regulatory_lookup_json(JSON.stringify(request.query), request.jurisdiction, request.asOf)
      const result = lookupSchema.parse(JSON.parse(json))
      return { data: result, codes: [result.status, ...result.reasons] }
    }
    case 'screen': {
      const outcomes = screenItems(request.items, request.laws, request.asOf)
      const codes = outcomes.flatMap((o) =>
        o.ok
          ? o.results.flatMap((r) => [r.law, r.status, ...r.reasons, ...r.matches.map((m) => m.designation)])
          : [],
      )
      return { data: outcomes, codes }
    }
  }
}

self.onmessage = async (event: MessageEvent<EngineRequest>) => {
  const { id } = event.data
  let response: EngineResponse
  try {
    ready ??= init({ module_or_path: wasmUrl })
    await ready
    const { data, codes } = run(event.data)
    response = { id, ok: true, data, labels: labelsFor(codes) }
  } catch (error) {
    ready = undefined
    response = { id, ok: false, message: String(error) }
  }
  self.postMessage(response)
}
