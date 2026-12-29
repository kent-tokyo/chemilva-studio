// Turns the revisions as entered into the engine's input. No totals are computed here.
import type { Basis, Line, Unit } from './model'

export interface CompositionInput {
  product: string
  items: { id: string; basis: Basis; lines: InputLine[] }[]
}

interface InputLine {
  component: { kind: 'cas'; cas: string } | { kind: 'item'; id: string } | { kind: 'undisclosed'; name?: string }
  percent?: { min: string; max: string }
}

export interface ExpandableRevision {
  id: string
  basis: Basis
  lines: Line[]
}

const SCALE = 1_000_000_000n

/** An entered decimal as a percent string of at most nine decimals, rounded outward. */
function percentText(value: string, unit: Unit, up: boolean): string {
  const [whole, fraction = ''] = value.split('.')
  let units = BigInt(whole!) * SCALE + BigInt(fraction.padEnd(9, '0'))
  // 10,000 ppm is 1 percent.
  if (unit === 'ppm') units = units / 10_000n + (up && units % 10_000n ? 1n : 0n)
  const rest = (units % SCALE).toString().padStart(9, '0').replace(/0+$/, '')
  return rest ? `${units / SCALE}.${rest}` : `${units / SCALE}`
}

/** An amount that is blank, undisclosed or on another basis is left out: unknown, never zero. */
function percentOf(line: Line, basis: Basis): { min: string; max: string } | undefined {
  const { amount, unit } = line
  if (line.basis !== basis || amount.type === 'undisclosed') return undefined
  const [min, max] = amount.type === 'exact' ? [amount.value, amount.value] : [amount.min, amount.max]
  if (min === '' || max === '') return undefined
  return { min: percentText(min, unit, false), max: percentText(max, unit, true) }
}

/** `revisions` must hold every revision the product reaches; `casOf` maps substance IDs. */
export function toCompositionInput(
  product: ExpandableRevision,
  revisions: Map<string, ExpandableRevision>,
  casOf: Map<string, string>,
): CompositionInput {
  const items: CompositionInput['items'] = []
  const seen = new Set<string>()
  const queue = [product]
  while (queue.length > 0) {
    const revision = queue.pop()!
    if (seen.has(revision.id)) continue
    seen.add(revision.id)
    const lines = revision.lines.map((line): InputLine => {
      const { component } = line
      const percent = percentOf(line, revision.basis)
      if (component.kind === 'substance') {
        return { component: { kind: 'cas', cas: casOf.get(component.substanceId) ?? '' }, percent }
      }
      if (component.kind === 'material') {
        const child = revisions.get(component.revisionId)
        if (child) queue.push(child)
        return { component: { kind: 'item', id: component.revisionId }, percent }
      }
      const name = component.kind === 'undisclosed' && component.name ? component.name : undefined
      return { component: { kind: 'undisclosed', name }, percent }
    })
    items.push({ id: revision.id, basis: revision.basis, lines })
  }
  return { product: product.id, items }
}

/**
 * The engine's totals as one line per substance, for the functions that take substances.
 * The amounts are the engine's; nothing is added up here.
 */
export function expandedLines(
  expansion: { basis: Basis; substances: { cas: string; total: { min: string; max: string } }[]; unknown?: { total: { min: string; max: string } } | null },
  idOf: Map<string, string>,
): Line[] {
  const line = (id: string, component: Line['component'], { min, max }: { min: string; max: string }): Line => ({
    id,
    component,
    amount: min === max ? { type: 'exact', value: min } : { type: 'range', min, max },
    unit: 'percent',
    basis: expansion.basis,
    source: '',
  })
  return [
    ...expansion.substances.map((s) => {
      const substanceId = idOf.get(s.cas)
      return line(`cas:${s.cas}`, substanceId ? { kind: 'substance', substanceId } : { kind: 'undisclosed', name: s.cas }, s.total)
    }),
    ...(expansion.unknown ? [line('unknown', { kind: 'undisclosed', name: '' }, expansion.unknown.total)] : []),
  ]
}
