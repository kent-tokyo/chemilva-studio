// The structure of formulations as entered. Totals and expansion are chemical
// calculations and belong to Chemilva (see docs/engine-requests).
import { z } from 'zod'

export const bases = ['mass_percent', 'volume_percent', 'mole_percent'] as const
export const units = ['percent', 'ppm'] as const
export type Basis = (typeof bases)[number]
export type Unit = (typeof units)[number]

const id = z.string().min(1).max(200)
const text = z.string().max(1000)

export const componentSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('none') }),
  z.strictObject({ kind: z.literal('substance'), substanceId: id }),
  z.strictObject({ kind: z.literal('material'), revisionId: id }),
  z.strictObject({ kind: z.literal('undisclosed'), name: text }),
])

/** An empty value means "not entered", which is different from "0". */
export const amountSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('exact'), value: text }),
  z.strictObject({ type: z.literal('range'), min: text, max: text }),
  z.strictObject({ type: z.literal('undisclosed') }),
])

export const lineSchema = z.strictObject({
  id,
  component: componentSchema,
  amount: amountSchema,
  unit: z.enum(units),
  basis: z.enum(bases),
  source: text,
})

export type Component = z.infer<typeof componentSchema>
export type Amount = z.infer<typeof amountSchema>
export type Line = z.infer<typeof lineSchema>

export function newLine(basis: Basis): Line {
  return {
    id: crypto.randomUUID(),
    component: { kind: 'none' },
    amount: { type: 'exact', value: '' },
    unit: 'percent',
    basis,
    source: '',
  }
}

export const DECIMAL_AMOUNT = /^\d+(\.\d{1,9})?$/
const DECIMAL = DECIMAL_AMOUNT

/** Exact comparison of two checked decimals, without floating point. */
function scaled(value: string): bigint {
  const [whole, fraction = ''] = value.split('.')
  return BigInt(whole!) * 1_000_000_000n + BigInt(fraction.padEnd(9, '0'))
}

export type AmountError = 'notNumber' | 'tooLarge' | 'reversed' | 'halfRange'

export function amountError(amount: Amount, unit: Unit): AmountError | null {
  if (amount.type === 'undisclosed') return null
  const values = amount.type === 'exact' ? [amount.value] : [amount.min, amount.max]
  if (amount.type === 'range' && (amount.min === '') !== (amount.max === '')) return 'halfRange'
  const limit = scaled(unit === 'ppm' ? '1000000' : '100')
  for (const value of values) {
    if (value === '') continue
    if (!DECIMAL.test(value)) return 'notNumber'
    if (scaled(value) > limit) return 'tooLarge'
  }
  if (amount.type === 'range' && amount.min !== '' && scaled(amount.min) > scaled(amount.max)) return 'reversed'
  return null
}

export function formatAmount(line: Line, undisclosed: string, blank: string): string {
  const { amount } = line
  const unit = line.unit === 'ppm' ? 'ppm' : '%'
  if (amount.type === 'undisclosed') return undisclosed
  if (amount.type === 'exact') return amount.value === '' ? blank : `${amount.value} ${unit}`
  return amount.min === '' && amount.max === '' ? blank : `${amount.min}–${amount.max} ${unit}`
}

export interface RevisionRef {
  id: string
  itemId: string
  lines: Line[]
}

/** True if using `revisionId` inside `itemId` would make an item contain itself. */
export function wouldCycle(itemId: string, revisionId: string, revisions: Map<string, RevisionRef>): boolean {
  const seen = new Set<string>()
  const queue = [revisionId]
  while (queue.length > 0) {
    const revision = revisions.get(queue.pop()!)
    if (!revision || seen.has(revision.id)) continue
    // Items, not revisions: an older revision of A inside B still makes A contain A.
    if (revision.itemId === itemId) return true
    seen.add(revision.id)
    for (const line of revision.lines) {
      if (line.component.kind === 'material') queue.push(line.component.revisionId)
    }
  }
  return false
}

export type LineError = AmountError | 'noComponent' | 'missing' | 'cycle'

export function lineError(
  line: Line,
  itemId: string,
  revisions: Map<string, RevisionRef>,
  substanceIds: Set<string>,
): LineError | null {
  const { component } = line
  if (component.kind === 'none') return 'noComponent'
  if (component.kind === 'substance' && !substanceIds.has(component.substanceId)) return 'missing'
  if (component.kind === 'material') {
    if (!revisions.has(component.revisionId)) return 'missing'
    if (wouldCycle(itemId, component.revisionId, revisions)) return 'cycle'
  }
  return amountError(line.amount, line.unit)
}

export interface TreeNode {
  line: Line
  children: TreeNode[]
}

export function tree(lines: Line[], revisions: Map<string, RevisionRef>, trail = new Set<string>()): TreeNode[] {
  return lines.map((line) => {
    const { component } = line
    if (component.kind !== 'material' || trail.has(component.revisionId)) return { line, children: [] }
    const child = revisions.get(component.revisionId)
    const next = new Set(trail).add(component.revisionId)
    return { line, children: child ? tree(child.lines, revisions, next) : [] }
  })
}

/** Every route to a substance or an undisclosed part, keeping each step as entered. */
export function paths(nodes: TreeNode[], above: Line[] = []): Map<string, Line[][]> {
  const found = new Map<string, Line[][]>()
  const add = (key: string, path: Line[]) => found.set(key, [...(found.get(key) ?? []), path])
  for (const { line, children } of nodes) {
    const path = [...above, line]
    if (line.component.kind === 'substance') add(line.component.substanceId, path)
    else if (line.component.kind === 'undisclosed') add('', path)
    else if (line.component.kind === 'material') {
      for (const [key, inner] of paths(children, path)) inner.forEach((p) => add(key, p))
    }
  }
  return found
}
