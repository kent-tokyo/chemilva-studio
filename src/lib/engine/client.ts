import engine from '@kent-tokyo/chemilva/package.json'
import type { CompositionInput } from '@/lib/composition/expansion'
import type { Query } from './cas'
import type {
  EngineCall,
  EngineResponse,
  Expansion,
  LabelMap,
  Lookup,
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

export type ExpandOutcome = { ok: true; expansion: Expansion } | { ok: false; message: string }

export async function expand(input: CompositionInput) {
  const { data } = await call({ type: 'expand', input })
  return data as ExpandOutcome
}

export async function screen(items: ScreenItem[], laws: string[], asOf: string) {
  const { data, labels } = await call({ type: 'screen', items, laws, asOf })
  return { outcomes: data as ScreenOutcome[], labels }
}
