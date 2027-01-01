import engine from '@kent-tokyo/chemilva/package.json'
import type { CompositionInput } from '@/lib/composition/expansion'
import type { HandledInput } from '@/lib/reports/handled'
import type { Query } from './cas'
import type {
  Classification, HandledReport,
  EngineCall,
  Extraction,
  GhsLookup,
  MixtureReport,
  SdsReport,
  SdsChange,
  RawAssessment,
  EngineResponse,
  Expansion,
  LabelMap,
  Lookup,
  OwnLists,
  ScreenItem,
  ScreenOutcome,
} from './schema'

export const engineVersion: string = engine.version

type Pending = { resolve: (value: { data: unknown; labels: LabelMap }) => void; reject: (error: Error) => void }

let worker: Worker | undefined
let nextId = 0
const pending = new Map<number, Pending>()

/** A failed load is cached by the worker's module loader, so the next call starts a new one. */
function dispose(error: Error) {
  worker?.terminate()
  worker = undefined
  const waiting = [...pending.values()]
  pending.clear()
  waiting.forEach((p) => p.reject(error))
}

function start() {
  const created = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
  created.onerror = () => dispose(new Error('engine worker failed'))
  created.onmessage = (event: MessageEvent<EngineResponse>) => {
    const response = event.data
    const request = pending.get(response.id)
    if (!request) return
    if (!response.ok) return dispose(new Error(response.message))
    pending.delete(response.id)
    request.resolve(response)
  }
  return created
}

/** Callers that can be superseded keep their own sequence number and drop old answers. */
function call(request: EngineCall, timeoutMs = 60_000): Promise<{ data: unknown; labels: LabelMap }> {
  const id = ++nextId
  worker ??= start()
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => dispose(new Error('engine timeout')), timeoutMs)
    pending.set(id, {
      resolve: (value) => {
        clearTimeout(timer)
        resolve(value)
      },
      reject: (error) => {
        clearTimeout(timer)
        reject(error)
      },
    })
    worker!.postMessage({ id, ...request })
  })
}

// The worker validates everything against the schemas before answering.
export async function lookup(query: Query, jurisdiction: string, asOf: string) {
  const { data, labels } = await call({ type: 'lookup', query, jurisdiction, asOf })
  return { result: data as Lookup, labels }
}

export async function listLaws() {
  const { data, labels } = await call({ type: 'laws' })
  return { laws: data as string[], labels }
}

export type Answer<T> = { ok: true; value: T } | { ok: false; message: string }
export interface ClassifyResult {
  report: Classification
  names: Record<'ja' | 'en' | 'zh-CN', Record<string, string>>
}

export async function classify(mixture: unknown, ruleBook: 'jis' | 'clp') {
  return (await call({ type: 'classify', mixture, ruleBook })).data as Answer<ClassifyResult>
}

export async function statements(codes: string[], lang: 'ja' | 'en') {
  return (await call({ type: 'statements', codes, lang })).data as { code: string; text: string | null }[]
}

export async function handledAmounts(input: HandledInput) {
  return (await call({ type: 'handled', input })).data as Answer<HandledReport>
}

export async function evaluateMixture(mixture: unknown, asOf: string) {
  const { data, labels } = await call({ type: 'mixture', mixture, asOf })
  return { answer: data as Answer<MixtureReport>, labels }
}

export async function checkDatasets(datasets: string) {
  return (await call({ type: 'ghsCheck', datasets })).data as Answer<true>
}

export async function ghsLookup(datasets: string, cas: string[], jurisdiction: string, asOf: string) {
  const request = { type: 'ghsLookup', datasets, cas, jurisdiction, asOf } as const
  return (await call(request)).data as Answer<GhsLookup[]>
}

export type ExpandOutcome = { ok: true; expansion: Expansion } | { ok: false; message: string }

export async function expand(input: CompositionInput) {
  const { data } = await call({ type: 'expand', input })
  return data as ExpandOutcome
}

export async function screen(items: ScreenItem[], laws: string[], asOf: string, own?: OwnLists) {
  const { data, labels } = await call({ type: 'screen', items, laws, asOf, own })
  return { outcomes: data as ScreenOutcome[], labels }
}

export async function extractSds(lines: { location: string; text: string }[]) {
  return (await call({ type: 'extract', lines })).data as Answer<Extraction>
}

export async function sdsValidate(json: string) {
  return (await call({ type: 'sdsValidate', json })).data as Answer<SdsReport>
}

export async function sdsRoundtrip(json: string) {
  return (await call({ type: 'sdsRoundtrip', json })).data as Answer<unknown>
}

export async function sdsToMhlw(json: string) {
  return (await call({ type: 'sdsToMhlw', json })).data as Answer<{ mhlw: unknown; not_written: PathValue[] }>
}

export async function sdsFromMhlw(json: string) {
  return (await call({ type: 'sdsFromMhlw', json })).data as Answer<{ document: unknown; assumed: unknown[]; text_only: PathValue[] }>
}

export async function assessChanges(documents: string, previous: string, current: string) {
  return (await call({ type: 'assess', documents, previous, current })).data as Answer<RawAssessment>
}

export async function checkSnapshots(json: string) {
  return (await call({ type: 'snapshots', json })).data as Answer<boolean>
}

/** A trade or transport call; the caller checks the shape of what it shows. */
export async function tradeCall(request: Extract<EngineCall, { type: 'hs' | 'us49' | 'us49Sds' | 'road' }>) {
  return (await call(request)).data as Answer<unknown>
}

export async function sdsCompare(before: string, after: string) {
  return (await call({ type: 'sdsCompare', before, after })).data as Answer<SdsChange[]>
}

export type { SdsChange }
export type PathValue = { path: string; value: string }
