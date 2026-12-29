// Content surveys and PRTR records. Totals come from the engine; nothing chemical is calculated here.
import type { Basis, Line } from '@/lib/composition/model'
import type { Expansion } from '@/lib/engine/schema'
import { convert, parseQuantity, type Movement, type Unit } from '@/lib/inventory/model'

export const surveyColumns = ['product', 'version', 'cas', 'name', 'content', 'status', 'route'] as const
export type SurveyColumn = (typeof surveyColumns)[number]
/** What a new survey sends out: no route, so no material is named. */
export const defaultColumns: SurveyColumn[] = ['product', 'version', 'cas', 'name', 'content', 'status']

interface Node {
  id: string
  itemId: string
  basis: Basis
  lines: Line[]
}

export interface Step {
  itemId: string
  /** The amount as entered on this level, with its unit. */
  entered: string
}

export const enteredText = (line: Line) =>
  line.amount.type === 'undisclosed'
    ? ''
    : line.amount.type === 'exact'
      ? line.amount.value && `${line.amount.value} ${line.unit === 'ppm' ? 'ppm' : '%'}`
      : line.amount.min && line.amount.max
        ? `${line.amount.min}–${line.amount.max} ${line.unit === 'ppm' ? 'ppm' : '%'}`
        : ''

export interface Walk {
  /** One entry for each place the substance is written: the materials passed, and the amount there. */
  routes: { substanceId: string; steps: Step[]; entered: string }[]
  /** Rows that leave something unknown, with the material they are in (null: the product itself). */
  gaps: { itemId: string | null; reason: 'undisclosed' | 'noAmount' }[]
  /** Every material version the product reaches. */
  materials: { itemId: string; revisionId: string }[]
}

export function walk(revisionId: string, revisions: Map<string, Node>): Walk {
  const found: Walk = { routes: [], gaps: [], materials: [] }
  const visit = (id: string, steps: Step[], seen: Set<string>) => {
    const revision = revisions.get(id)
    if (!revision || seen.has(id)) return
    const itemId = steps.at(-1)?.itemId ?? null
    for (const line of revision.lines) {
      const { component } = line
      if (component.kind === 'undisclosed' || component.kind === 'none') {
        found.gaps.push({ itemId, reason: 'undisclosed' })
        continue
      }
      if (!enteredText(line)) found.gaps.push({ itemId, reason: 'noAmount' })
      if (component.kind === 'substance') {
        found.routes.push({ substanceId: component.substanceId, steps, entered: enteredText(line) })
        continue
      }
      const child = revisions.get(component.revisionId)
      if (!child) continue
      if (!found.materials.some((m) => m.revisionId === child.id)) found.materials.push({ itemId: child.itemId, revisionId: child.id })
      visit(child.id, [...steps, { itemId: child.itemId, entered: enteredText(line) }], new Set([...seen, id]))
    }
  }
  visit(revisionId, [], new Set())
  return found
}

/** The route as written for a reader; a hidden material ends it, so nothing under it is named. */
export function routeText(steps: Step[], nameOf: (itemId: string) => string, hidden: Set<string>, hiddenLabel: string, directLabel: string) {
  const parts: string[] = []
  for (const step of steps) {
    if (hidden.has(step.itemId)) {
      parts.push(hiddenLabel)
      break
    }
    parts.push(nameOf(step.itemId))
  }
  return parts.join(' > ') || directLabel
}

/** "found" never means complete, and nothing here says a substance is absent from a product. */
export type ContentStatus = 'found' | 'foundWithUnknown' | 'unknownPart' | 'notEntered'

export function contentOf(expansion: Expansion, cas: string): { status: ContentStatus; content: string } {
  const hit = expansion.substances.find((s) => s.cas === cas)
  const unknown = Boolean(expansion.unknown)
  if (!hit) return { status: unknown ? 'unknownPart' : 'notEntered', content: '' }
  const { min, max } = hit.total
  return { status: unknown ? 'foundWithUnknown' : 'found', content: min === max ? `${min} %` : `${min}–${max} %` }
}

/** April to March in Japan. */
export function fiscalYearOf(day: string): number {
  const [year, month] = day.split('-').map(Number)
  return month! >= 4 ? year! : year! - 1
}

export const japanDay = (iso: string) => new Date(Date.parse(iso) + 9 * 3600_000).toISOString().slice(0, 10)

export interface StockMovement extends Movement {
  id: string
  containerId: string
  at: string
  on?: string
}

export const movedOn = (move: StockMovement) => move.on || japanDay(move.at)

interface Held {
  id: string
  code: string
  revisionId: string
  unit: Unit
}

export interface Issued {
  revisionId: string
  dimension: 'mass' | 'volume'
  /** In kg or L. */
  quantity: string
  unit: 'kg' | 'L'
  moves: { move: StockMovement; container: Held }[]
}

const thousandth = (value: bigint) => {
  // value is in millionths of g or mL; kg and L keep nine decimals, so nothing is rounded.
  const sign = value < 0n ? '-' : ''
  const positive = value < 0n ? -value : value
  const fraction = (positive % 1_000_000_000n).toString().padStart(9, '0').replace(/0+$/, '')
  return `${sign}${positive / 1_000_000_000n}${fraction && `.${fraction}`}`
}

/**
 * What a site issued in a fiscal year, and what moved between it and other sites.
 * A transfer is listed, never counted: it is counted where it is issued.
 */
export function siteActivity(
  moves: StockMovement[],
  containers: Held[],
  siteOf: (locationId: string | null) => string | null,
  site: string,
  year: number,
) {
  const byId = new Map(containers.map((c) => [c.id, c]))
  const issued = new Map<string, { row: Omit<Issued, 'quantity'>; sum: bigint }>()
  const transfers: { move: StockMovement; container: Held }[] = []
  for (const move of moves) {
    const container = byId.get(move.containerId)
    if (!container || fiscalYearOf(movedOn(move)) !== year) continue
    const from = siteOf(move.from)
    const to = siteOf(move.to)
    if (move.kind === 'move' && from !== to && (from === site || to === site)) transfers.push({ move, container })
    if (move.kind !== 'out' || from !== site) continue
    const mass = container.unit === 'kg' || container.unit === 'g'
    const value = convert(parseQuantity(move.quantity) ?? 0n, container.unit, mass ? 'g' : 'mL')!
    const key = `${container.revisionId}:${mass}`
    const entry = issued.get(key) ?? {
      row: { revisionId: container.revisionId, dimension: mass ? ('mass' as const) : ('volume' as const), unit: mass ? ('kg' as const) : ('L' as const), moves: [] },
      sum: 0n,
    }
    entry.sum += value
    entry.row.moves.push({ move, container })
    issued.set(key, entry)
  }
  return {
    issued: [...issued.values()].map(({ row, sum }): Issued => ({ ...row, quantity: thousandth(sum) })),
    transfers,
  }
}

/** Pairs where an issued version already holds another issued one: entering both amounts counts it twice. */
export function doubleCounts(issuedRevisionIds: string[], revisions: Map<string, Node>) {
  const items = new Map(issuedRevisionIds.map((id) => [revisions.get(id)?.itemId, id]))
  return issuedRevisionIds.flatMap((outer) =>
    walk(outer, revisions).materials.flatMap((m) => (items.has(m.itemId) ? [{ outer, inner: items.get(m.itemId)! }] : [])),
  )
}

export const releases = ['air', 'water', 'soil', 'landfill', 'sewer', 'offsite'] as const
export const methods = ['balance', 'measured', 'factor', 'property', 'other'] as const
export const prtrFields = ['handled', 'handledHow', ...releases, 'method', 'factor', 'factorSource', 'correction'] as const
export type PrtrField = (typeof prtrFields)[number]
export type PrtrRow = { cas: string } & Record<PrtrField, string>

export const emptyRow = (cas: string): PrtrRow => ({ cas, ...(Object.fromEntries(prtrFields.map((f) => [f, ''])) as Record<PrtrField, string>) })

/** A blank amount is not determined; it is never read as zero. */
export const amountOk = (text: string) => text === '' || text === '0' || parseQuantity(text) !== null

export function rowStatus(row: PrtrRow): 'incomplete' | 'factorMissing' | 'recorded' {
  if (row.method === 'factor' && (!row.factor.trim() || !row.factorSource.trim())) return 'factorMissing'
  const needed = [row.handled, row.handledHow, row.method, ...releases.map((r) => row[r])]
  return needed.every((v) => v.trim()) ? 'recorded' : 'incomplete'
}

