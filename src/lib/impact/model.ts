// What a list change or a customer rule reaches, traced through the formulations.
import { z } from 'zod'
import type { Item, Revision, Substance } from '@/lib/db/db'
import { formatAmount } from '@/lib/composition/model'
import { emptyDocument, type SdsDocument } from '@/lib/sds/model'

/** The parts of a registry snapshot shown to the user. The engine validates the whole. */
export const snapshotSchema = z.looseObject({
  id: z.string(),
  law: z.string(),
  coverage: z.looseObject({ from: z.string(), until: z.string().nullable().optional() }),
  source: z.looseObject({
    publisher: z.string(),
    title: z.string(),
    url: z.string(),
    retrieved_on: z.string(),
    sha256: z.string(),
  }),
  entries: z.array(
    z.looseObject({
      id: z.string(),
      effective: z.looseObject({ from: z.string(), until: z.string().nullable().optional() }),
    }),
  ),
})
export type Snapshot = z.infer<typeof snapshotSchema>
export const snapshotsSchema = z.array(snapshotSchema).min(1)

/** Two editions can be compared if they cover the same laws and are not the same content. */
export function comparable(previous: Snapshot[], current: Snapshot[]): boolean {
  const laws = (s: Snapshot[]) => [...new Set(s.map((x) => x.law))].sort().join()
  return laws(previous) === laws(current) && JSON.stringify(previous) !== JSON.stringify(current)
}

export type Phase = 'upcoming' | 'inForce' | 'ended'

/** Where a date falls in an entry's period: start inclusive, end exclusive. */
export function phaseOf(effective: { from: string; until?: string | null }, asOf: string): Phase {
  if (asOf < effective.from) return 'upcoming'
  return effective.until && asOf >= effective.until ? 'ended' : 'inForce'
}

export interface Leaf {
  /** Empty where the formulation does not disclose the substance. */
  cas: string
  name: string
  /** Material codes passed through, then the substance. */
  route: string
}

/** The revision a product or material is judged by: the latest issued, else the draft. */
export function currentRevision(itemId: string, revisions: Revision[]): Revision | undefined {
  const mine = revisions.filter((r) => r.itemId === itemId).sort((a, b) => b.number - a.number)
  return mine.find((r) => r.status === 'issued') ?? mine[0]
}

export function leavesOf(
  revision: Revision,
  items: Item[],
  revisions: Revision[],
  substances: Substance[],
  through: string[] = [],
  seen: Set<string> = new Set(),
): Leaf[] {
  if (seen.has(revision.id)) return []
  const inside = new Set(seen).add(revision.id)
  return revision.lines.flatMap((line): Leaf[] => {
    const amount = formatAmount(line, '?', '—')
    const { component } = line
    if (component.kind === 'material') {
      const child = revisions.find((r) => r.id === component.revisionId)
      const item = child && items.find((i) => i.id === child.itemId)
      return child && item
        ? leavesOf(child, items, revisions, substances, [...through, `${item.code} v${child.number} (${amount})`], inside)
        : []
    }
    const substance = component.kind === 'substance' ? substances.find((s) => s.id === component.substanceId) : undefined
    const name = substance?.name ?? (component.kind === 'undisclosed' ? component.name : '')
    return [
      { cas: substance?.cas ?? '', name, route: [...through, `${substance?.cas || name} (${amount})`].join(' → ') },
    ]
  })
}

/**
 * The leaves as an SDS document for the engine, which matches by CAS and name only. The
 * concentrations are placeholders that it does not read.
 */
export function identityDocument(id: string, leaves: Leaf[]): SdsDocument {
  const document = emptyDocument(id, 'ja', 'JP', '2000-01-01')
  document.product = { id, name: id, cas: null, recommended_uses: '' }
  document.composition.components = leaves.map((leaf, i) => ({
    id: String(i),
    name: leaf.name || leaf.cas,
    cas: leaf.cas || null,
    identity_note: '',
    concentration: { min: 0, max: 100, basis: 'mass_percent' },
    references: [],
  }))
  return document
}

export const ruleTypes = ['prohibited', 'report', 'threshold'] as const
export const ruleSchema = z.strictObject({
  cas: z.string(),
  type: z.enum(ruleTypes),
  /** A plain decimal, or '' where the rule has none. */
  threshold: z.string(),
  unit: z.enum(['%', 'ppm', '']),
  from: z.string(),
  until: z.string(),
  note: z.string().max(1000),
})
export type Rule = z.infer<typeof ruleSchema>

export type RuleProblem = 'cas' | 'type' | 'threshold' | 'unit' | 'date' | 'period'

export function ruleProblem(row: Record<keyof Rule, string>, validCas: (cas: string) => boolean): RuleProblem | null {
  if (!validCas(row.cas)) return 'cas'
  if (!(ruleTypes as readonly string[]).includes(row.type)) return 'type'
  if (row.type === 'threshold') {
    if (!/^\d+(\.\d+)?$/.test(row.threshold)) return 'threshold'
    if (row.unit !== '%' && row.unit !== 'ppm') return 'unit'
  }
  const date = (v: string) => v === '' || (/^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)))
  if (!date(row.from) || !date(row.until)) return 'date'
  if (row.from && row.until && row.until <= row.from) return 'period'
  return null
}

export type RuleOutcome = 'prohibited' | 'report' | 'manual'

export interface RuleHit {
  itemId: string
  cas: string
  outcome: RuleOutcome
  threshold: string
  routes: string[]
}

/**
 * Which products contain a substance a customer's rule names on a date. Whether an amount
 * exceeds a threshold needs a composition total, which the engine does not give yet, so
 * such rules go to a person.
 */
export function ruleHits(
  rules: Rule[],
  asOf: string,
  products: { itemId: string; leaves: Leaf[] }[],
): RuleHit[] {
  const active = rules.filter((r) => (!r.from || r.from <= asOf) && (!r.until || asOf < r.until))
  return products.flatMap(({ itemId, leaves }) =>
    active.flatMap((rule): RuleHit[] => {
      const found = leaves.filter((l) => l.cas === rule.cas)
      if (found.length === 0) return []
      return [
        {
          itemId,
          cas: rule.cas,
          outcome: rule.type === 'threshold' ? 'manual' : rule.type,
          threshold: rule.type === 'threshold' ? `${rule.threshold} ${rule.unit}` : '',
          routes: found.map((l) => l.route),
        },
      ]
    }),
  )
}

export const ruleFields = ['cas', 'type', 'threshold', 'unit', 'from', 'until', 'note'] as const
export type RuleField = (typeof ruleFields)[number]

const typeWords: Record<string, (typeof ruleTypes)[number]> = {
  prohibited: 'prohibited',
  禁止: 'prohibited',
  report: 'report',
  要報告: 'report',
  需报告: 'report',
  threshold: 'threshold',
  閾値: 'threshold',
  阈值: 'threshold',
}

/** Rows of a customer's table, through the columns the user assigned. Blank rows are passed over. */
export function rulesFrom(
  rows: string[][],
  mapping: Record<RuleField, string>,
  firstLine: number,
  validCas: (cas: string) => boolean,
): { rules: Rule[]; problems: { line: number; problem: RuleProblem }[] } {
  const rules: Rule[] = []
  const problems: { line: number; problem: RuleProblem }[] = []
  rows.forEach((row, i) => {
    if (row.every((cell) => cell.trim() === '')) return
    const read = (field: RuleField) => (mapping[field] === '' ? '' : (row[Number(mapping[field])] ?? '').trim())
    const type = read('type')
    const raw = {
      cas: read('cas'),
      type: typeWords[type.toLowerCase()] ?? type,
      threshold: read('threshold'),
      unit: read('unit').replace('％', '%').toLowerCase(),
      from: read('from'),
      until: read('until'),
      note: read('note').slice(0, 1000),
    }
    const problem = ruleProblem(raw, validCas)
    if (problem) problems.push({ line: firstLine + i, problem })
    else {
      const threshold = raw.type === 'threshold'
      rules.push(ruleSchema.parse({ ...raw, threshold: threshold ? raw.threshold : '', unit: threshold ? raw.unit : '' }))
    }
  })
  return { rules, problems }
}

/** An updated list replaces the earlier one of the same customer and name. */
export function latestLists<T extends { customer: string; name: string; importedAt: string }>(lists: T[]): T[] {
  const latest = new Map<string, T>()
  for (const list of [...lists].sort((a, b) => a.importedAt.localeCompare(b.importedAt)))
    latest.set(JSON.stringify([list.customer, list.name]), list)
  return [...latest.values()]
}
