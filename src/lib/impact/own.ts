import type { RegDataset } from '@/lib/db/db'
import { lawCodes, type OwnLists } from '@/lib/engine/schema'
import { snapshotsSchema } from './model'

export interface OwnChoice extends OwnLists {
  /** The laws each dataset is used for, by dataset id. */
  used: Map<string, string[]>
}

/**
 * For each law without a bundled list, the dataset retrieved most recently (then
 * imported most recently). Editions are never merged, and a bundled list is never replaced.
 */
export function ownLists(datasets: RegDataset[], bundled: string[]): OwnChoice {
  const best = new Map<string, { id: string; rank: string; snapshots: unknown[] }>()
  for (const dataset of datasets) {
    let snapshots
    try {
      snapshots = snapshotsSchema.parse(JSON.parse(dataset.json))
    } catch {
      continue // A damaged dataset is not used; the other datasets still are.
    }
    for (const law of new Set(snapshots.map((s) => s.law))) {
      if (bundled.includes(law) || !(lawCodes as readonly string[]).includes(law)) continue
      const mine = snapshots.filter((s) => s.law === law)
      const rank = `${mine.map((s) => s.source.retrieved_on).sort().at(-1)} ${dataset.importedAt}`
      if (rank > (best.get(law)?.rank ?? '')) best.set(law, { id: dataset.id, rank, snapshots: mine })
    }
  }
  const laws = lawCodes.filter((law) => best.has(law))
  const used = new Map<string, string[]>()
  for (const law of laws) {
    const { id } = best.get(law)!
    used.set(id, [...(used.get(id) ?? []), law])
  }
  return { laws, used, json: laws.length ? JSON.stringify(laws.flatMap((law) => best.get(law)!.snapshots)) : '' }
}

/** One dataset from several files, such as a catalogue and its amendments. */
export function joinSnapshots(texts: string[]): string {
  if (texts.length === 1) return texts[0]!
  return JSON.stringify(texts.flatMap((text) => JSON.parse(text) as unknown))
}
