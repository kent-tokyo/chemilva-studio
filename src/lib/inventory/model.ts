// Stock and work records. Quantities are exact decimals, held as integers of one millionth,
// and are converted only within mass or within volume.
export const units = ['kg', 'g', 'L', 'mL'] as const
export type Unit = (typeof units)[number]

const size: Record<Unit, { dimension: 'mass' | 'volume'; factor: bigint }> = {
  kg: { dimension: 'mass', factor: 1000n },
  g: { dimension: 'mass', factor: 1n },
  L: { dimension: 'volume', factor: 1000n },
  mL: { dimension: 'volume', factor: 1n },
}

const SCALE = 1_000_000n

export function parseQuantity(text: string): bigint | null {
  const match = /^(\d{1,12})(?:\.(\d{1,6}))?$/.exec(text.trim())
  return match ? BigInt(match[1]!) * SCALE + BigInt((match[2] ?? '').padEnd(6, '0')) : null
}

export function formatQuantity(value: bigint): string {
  const sign = value < 0n ? '-' : ''
  const positive = value < 0n ? -value : value
  const fraction = (positive % SCALE).toString().padStart(6, '0').replace(/0+$/, '')
  return `${sign}${positive / SCALE}${fraction && `.${fraction}`}`
}

/** `null` when the units measure different things, or the result would have to be rounded. */
export function convert(value: bigint, from: Unit, to: Unit): bigint | null {
  if (size[from].dimension !== size[to].dimension) return null
  const scaled = value * size[from].factor
  return scaled % size[to].factor === 0n ? scaled / size[to].factor : null
}

export type MoveKind = 'in' | 'out' | 'move' | 'adjust'

export interface Movement {
  kind: MoveKind
  /** A decimal in the container's unit; signed for an adjustment. */
  quantity: string
  from: string | null
  to: string | null
}

const signed = (text: string) => (text.startsWith('-') ? -(parseQuantity(text.slice(1)) ?? 0n) : (parseQuantity(text) ?? 0n))

/** What is at each location after the movements. */
export function balances(movements: Movement[]): Map<string, bigint> {
  const at = new Map<string, bigint>()
  const add = (location: string | null, value: bigint) => {
    if (location !== null) at.set(location, (at.get(location) ?? 0n) + value)
  }
  for (const m of movements) {
    const value = signed(m.quantity)
    add(m.from, -value)
    add(m.to, value)
  }
  return at
}

export const total = (at: Map<string, bigint>) => [...at.values()].reduce((sum, v) => sum + v, 0n)

export const workFields = ['description', 'amount', 'frequency', 'duration', 'ventilation', 'measures', 'evidence', 'reviewer', 'nextReviewOn'] as const
export type WorkField = (typeof workFields)[number]
export const ventilations = ['unknown', 'none', 'general', 'local_exhaust', 'enclosed'] as const

export interface MethodRecord {
  name: string
  version: string
  result: string
}

export interface WorkFacts extends Record<WorkField, string> {
  method: MethodRecord
}

/**
 * Where a work record stands. Studio runs no assessment method, so nothing is ever "safe":
 * the most it can say is that a person recorded a result of their own method.
 */
export function workStatus(work: WorkFacts): { status: 'incomplete' | 'unassessed' | 'recorded'; missing: WorkField[] } {
  const missing = workFields.filter((f) => (f === 'ventilation' ? work[f] === 'unknown' : !work[f].trim()))
  const assessed = [work.method.name, work.method.version, work.method.result].every((v) => v.trim())
  return { status: missing.length > 0 ? 'incomplete' : assessed ? 'recorded' : 'unassessed', missing }
}
