import type { LawResult } from './schema'

/** What a screening says. There is deliberately no "not applicable": the engine never asserts it here. */
export type Category = 'listed' | 'notListed' | 'insufficient' | 'unsupported'

export function categoryOf(result: LawResult): Category {
  if (result.matches.length > 0) return 'listed'
  if (result.reasons.includes('no_source_for_law')) return 'unsupported'
  // Outside the verified period, absence from the list says nothing.
  if (result.reasons.includes('outside_snapshot_period') || !result.reasons.includes('not_in_source_list')) {
    return 'insufficient'
  }
  return 'notListed'
}
