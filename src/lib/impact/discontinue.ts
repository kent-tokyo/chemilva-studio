// What stops when a material can no longer be had: every product and material whose current
// formulation holds it, directly or through other materials.
import type { Item, Revision } from '@/lib/db/db'
import { currentRevision } from './model'

export interface Reached {
  item: Item
  revision: Revision
  /** Item codes from the direct user down to the material, the material excluded. */
  through: string[]
}

export function reachedBy(materialId: string, items: Item[], revisions: Revision[]): Reached[] {
  const byId = new Map(revisions.map((r) => [r.id, r]))
  const codes = new Map(items.map((i) => [i.id, i.code]))
  // The materials passed on the way, or null where this revision does not hold it.
  const path = (revision: Revision, seen: Set<string>): string[] | null => {
    if (seen.has(revision.id)) return null
    seen.add(revision.id)
    let shortest: string[] | null = null
    for (const line of revision.lines) {
      if (line.component.kind !== 'material') continue
      const child = byId.get(line.component.revisionId)
      if (!child) continue
      if (child.itemId === materialId) return []
      const below = path(child, seen)
      if (below && (!shortest || below.length + 1 < shortest.length)) shortest = [codes.get(child.itemId) ?? '?', ...below]
    }
    return shortest
  }
  return items.flatMap((item): Reached[] => {
    if (item.id === materialId || item.archived) return []
    const revision = currentRevision(item.id, revisions)
    const through = revision && path(revision, new Set())
    return through ? [{ item, revision, through }] : []
  })
}
