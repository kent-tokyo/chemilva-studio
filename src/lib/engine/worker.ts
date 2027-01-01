import init, {
  classify_mixture_json,
  composition_expand_json,
  ghs_endpoint_label,
  ghs_statement,
  ghs_lookup_json,
  check_jp_road_transport_json,
  HsTable,
  sds_check_us49_json,
  us49_transport_json,
  GhsCatalog,
  mixture_evaluate_json,
  prtr_handled_json,
  regulatory_lookup_json,
  RegulatoryRegistry,
  sds_assess_changes_json,
  sds_compare_json,
  sds_extract_json,
  sds_from_mhlw_json,
  sds_roundtrip_json,
  sds_to_mhlw_json,
  sds_validate_detailed_json,
} from '@kent-tokyo/chemilva'
import wasmUrl from '@kent-tokyo/chemilva/chemilva_wasm_bg.wasm?url'
import { classificationSchema, fromMhlwSchema, ghsLookupSchema, lookupSchema, mixtureReportSchema, assessmentSchema, expansionSchema, handledSchema, lawCodes, sdsDiffSchema, extractionSchema, sdsReportSchema, toMhlwSchema, type EngineRequest, type EngineResponse } from './schema'
import { availableLaws, labelsFor, screenItems } from './screen'

let ready: Promise<unknown> | undefined

/** Input the engine refuses is an answer for the screen, not an engine failure. */
function answer<T>(work: () => T): { ok: true; value: T } | { ok: false; message: string } {
  try {
    return { ok: true, value: work() }
  } catch (error) {
    return { ok: false, message: String(error) }
  }
}

function endpointLabels(endpoints: string[], lang: string): Record<string, string> {
  return Object.fromEntries(endpoints.map((key) => [key, ghs_endpoint_label(key, lang) ?? key]))
}

function run(request: EngineRequest): { data: unknown; codes: string[] } {
  switch (request.type) {
    case 'extract':
      return {
        data: answer(() => extractionSchema.parse(JSON.parse(sds_extract_json(JSON.stringify({ lines: request.lines }))))),
        codes: [],
      }
    case 'assess':
      return {
        data: answer(() =>
          assessmentSchema.parse(JSON.parse(sds_assess_changes_json(request.documents, request.previous, request.current))),
        ),
        codes: [],
      }
    case 'snapshots':
      // Building the registry is the engine's check of the snapshots.
      return { data: answer(() => (new RegulatoryRegistry(request.json).free(), true)), codes: [] }
    case 'hs':
      return {
        data: answer((): unknown => {
          const table = new HsTable(request.direction)
          try {
            if (request.op === 'search') return JSON.parse(table.search(request.value, request.asOf, 30))
            if (request.op === 'lookup') return JSON.parse(table.lookup(request.value, request.asOf))
            return JSON.parse(table.suggest(request.value))
          } finally {
            table.free()
          }
        }),
        codes: [],
      }
    case 'handled':
      return { data: answer(() => handledSchema.parse(JSON.parse(prtr_handled_json(JSON.stringify(request.input))))), codes: [] }
    case 'statements':
      return {
        data: request.codes.map((code) => ({ code, text: ghs_statement(code, request.lang) ?? null })),
        codes: [],
      }
    case 'us49':
      return { data: answer((): unknown => JSON.parse(us49_transport_json(request.request))), codes: [] }
    case 'us49Sds':
      return { data: answer((): unknown => JSON.parse(sds_check_us49_json(request.document))), codes: [] }
    case 'road':
      return { data: answer((): unknown => JSON.parse(check_jp_road_transport_json(request.load))), codes: [] }
    case 'sdsCompare':
      return {
        data: answer(() => sdsDiffSchema.parse(JSON.parse(sds_compare_json(request.before, request.after))).changes),
        codes: [],
      }
    case 'sdsValidate':
      return { data: answer(() => sdsReportSchema.parse(JSON.parse(sds_validate_detailed_json(request.json)))), codes: [] }
    case 'sdsRoundtrip':
      return { data: answer(() => JSON.parse(sds_roundtrip_json(request.json)) as unknown), codes: [] }
    case 'sdsToMhlw':
      return { data: answer(() => toMhlwSchema.parse(JSON.parse(sds_to_mhlw_json(request.json)))), codes: [] }
    case 'sdsFromMhlw':
      return { data: answer(() => fromMhlwSchema.parse(JSON.parse(sds_from_mhlw_json(request.json)))), codes: [] }
    case 'laws': {
      const laws = availableLaws()
      // Imported lists may add any law, so every code is labelled.
      return { data: laws, codes: [...lawCodes] }
    }
    case 'classify': {
      const data = answer(() => {
        const report = classificationSchema.parse(
          JSON.parse(classify_mixture_json(JSON.stringify(request.mixture), request.ruleBook)),
        )
        const keys = report.outcomes.map((o) => o.endpoint)
        return {
          report,
          names: { ja: endpointLabels(keys, 'ja'), en: endpointLabels(keys, 'en'), 'zh-CN': endpointLabels(keys, 'zh-cn') },
        }
      })
      return { data, codes: [] }
    }
    case 'mixture': {
      const data = answer(() =>
        mixtureReportSchema.parse(JSON.parse(mixture_evaluate_json(JSON.stringify(request.mixture), request.asOf))),
      )
      const statuses = data.ok ? data.value.assessments.map((a) => a.status) : []
      return { data, codes: [...new Set(statuses)] }
    }
    case 'ghsCheck': {
      const data = answer(() => {
        new GhsCatalog(request.datasets).free()
        return true
      })
      return { data, codes: [] }
    }
    case 'ghsLookup': {
      const data = answer(() =>
        request.cas.map((cas) =>
          ghsLookupSchema.parse(
            JSON.parse(
              ghs_lookup_json(JSON.stringify({ cas }), request.jurisdiction, request.asOf, request.datasets),
            ),
          ),
        ),
      )
      return { data, codes: [] }
    }
    case 'expand': {
      // Refused input (for example amounts above 100 percent) is an answer, not an engine failure.
      try {
        const expansion = expansionSchema.parse(JSON.parse(composition_expand_json(JSON.stringify(request.input))))
        return { data: { ok: true, expansion }, codes: [] }
      } catch (error) {
        return { data: { ok: false, message: String(error) }, codes: [] }
      }
    }
    case 'lookup': {
      const json = regulatory_lookup_json(JSON.stringify(request.query), request.jurisdiction, request.asOf)
      const result = lookupSchema.parse(JSON.parse(json))
      return { data: result, codes: [result.status, ...result.reasons] }
    }
    case 'screen': {
      const outcomes = screenItems(request.items, request.laws, request.asOf, request.own)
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
