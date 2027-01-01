import { useRef, useState } from 'react'
import { queryKey, toQuery, type Query } from '@/lib/engine/cas'
import { screen } from '@/lib/engine/client'
import type { LabelMap, LawResult, OwnLists } from '@/lib/engine/schema'

export type SearchState =
  | { status: 'idle' | 'loading' }
  | { status: 'error'; error: 'invalid' | 'failed' }
  | { status: 'done'; input: string; query: Query; asOf: string; results: LawResult[]; labels: LabelMap }

/** A newer search supersedes an older one, whose answer is dropped. */
export function useSearch() {
  const [state, setState] = useState<SearchState>({ status: 'idle' })
  const latest = useRef(0)

  const search = async (input: string, asOf: string, laws: string[], own?: OwnLists) => {
    const query = toQuery(input)
    if (!query) return
    const id = ++latest.current
    setState({ status: 'loading' })
    try {
      const { outcomes, labels } = await screen([{ key: queryKey(query), query }], laws, asOf, own)
      if (id !== latest.current) return
      const outcome = outcomes[0]!
      if (!outcome.ok) return setState({ status: 'error', error: outcome.error })
      setState({ status: 'done', input, query, asOf, results: outcome.results, labels })
    } catch {
      if (id === latest.current) setState({ status: 'error', error: 'failed' })
    }
  }
  return { state, search }
}

export function today(): string {
  const now = new Date()
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10)
}
