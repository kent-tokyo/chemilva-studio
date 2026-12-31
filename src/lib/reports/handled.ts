// The request for the engine's annual handled amount (PRTR). Quantities and formulations
// go in as they are recorded; every calculation is the engine's.
import { toCompositionInput, type CompositionInput, type ExpandableRevision } from '@/lib/composition/expansion'
import type { Issued } from '@/lib/inventory/model'

export interface HandledInput {
  fiscal_year: number
  issues: { item: string; quantity: { value: string; unit: 'kg' | 'L' } }[]
  items: CompositionInput['items']
}

export function toHandledInput(
  year: number,
  issued: Issued[],
  revisions: Map<string, ExpandableRevision>,
  casOf: Map<string, string>,
): HandledInput {
  const items = new Map<string, CompositionInput['items'][number]>()
  for (const { revisionId } of issued) {
    for (const item of toCompositionInput(revisions.get(revisionId)!, revisions, casOf).items) items.set(item.id, item)
  }
  return {
    fiscal_year: year,
    issues: issued.map((i) => ({ item: i.revisionId, quantity: { value: i.quantity, unit: i.unit } })),
    items: [...items.values()],
  }
}
