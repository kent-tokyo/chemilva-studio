import engine from '@kent-tokyo/chemilva/package.json'
import { lookupSchema, type EngineRequest, type EngineResponse, type Labels, type Lookup } from './schema'

export const engineVersion: string = engine.version

export interface LookupResult {
  result: Lookup
  statusLabels: Labels
  reasonLabels: Labels[]
}

export class StaleRequest extends Error {}

let worker: Worker | undefined
let latest = 0
let cancel: (() => void) | undefined

function dispose() {
  worker?.terminate()
  worker = undefined
}

/** A newer call supersedes an older one, whose answer is discarded. */
export function lookup(input: Omit<EngineRequest, 'id'>, timeoutMs = 60_000): Promise<LookupResult> {
  cancel?.()
  const id = ++latest
  worker ??= new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
  const current = worker

  return new Promise((resolve, reject) => {
    const finish = () => {
      clearTimeout(timer)
      current.onmessage = null
      current.onerror = null
      cancel = undefined
    }
    // A failed load is cached by the worker's module loader, so start again with a new one.
    const fail = (error: Error) => {
      finish()
      dispose()
      reject(error)
    }
    const timer = setTimeout(() => fail(new Error('engine timeout')), timeoutMs)
    cancel = () => {
      finish()
      reject(new StaleRequest())
    }
    current.onerror = () => fail(new Error('engine worker failed'))
    current.onmessage = (event: MessageEvent<EngineResponse>) => {
      const response = event.data
      if (response.id !== id) return
      if (!response.ok) return fail(new Error(response.message))
      finish()
      resolve({
        result: lookupSchema.parse(JSON.parse(response.json)),
        statusLabels: response.statusLabels,
        reasonLabels: response.reasonLabels,
      })
    }
    current.postMessage({ id, ...input } satisfies EngineRequest)
  })
}
