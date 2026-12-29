import type { Query } from '@/lib/engine/cas'
import type { LawResult } from '@/lib/engine/schema'

export interface Candidate {
  cas: string
  name: string
}

/** Every CAS number the matches point to. None is chosen for the user. */
export function candidatesOf(query: Query, results: LawResult[]): Candidate[] {
  const found = new Map<string, string>()
  for (const match of results.flatMap((r) => r.matches)) {
    for (const cas of match.cas) {
      // A group entry names several substances, so its name is not one substance's name.
      const name = match.cas.length === 1 ? (match.names[0] ?? match.legalName) : ''
      if (!found.get(cas)) found.set(cas, name)
    }
  }
  // A valid number can be registered even when no list holds it.
  if ('cas' in query) return [{ cas: query.cas, name: found.get(query.cas) ?? '' }]
  return [...found].map(([cas, name]) => ({ cas, name }))
}
