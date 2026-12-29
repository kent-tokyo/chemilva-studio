// Builds the engine inputs from a composition. No totals or verdicts are computed here.
import type { Basis, Line } from '@/lib/composition/model'
import type { EvaluationInput, Substance, SubstanceReview } from '@/lib/db/db'

export interface Candidate {
  basis: Basis
  lines: Line[]
}

export interface Interval {
  min: string
  max: string
}

const SCALE = 1_000_000_000n

/** An entered decimal as a percent string of at most nine decimals, rounded outward. */
function percentText(value: string, ppm: boolean, up: boolean): string {
  const [whole, fraction = ''] = value.split('.')
  let units = BigInt(whole!) * SCALE + BigInt(fraction.padEnd(9, '0'))
  // 10,000 ppm is 1 percent.
  if (ppm) units = units / 10_000n + (up && units % 10_000n ? 1n : 0n)
  const rest = (units % SCALE).toString().padStart(9, '0').replace(/0+$/, '')
  return rest ? `${units / SCALE}.${rest}` : `${units / SCALE}`
}

/** `undefined` means unknown (blank, undisclosed or on another basis), never zero. */
export function intervalOf(line: Line, basis: Basis): Interval | undefined {
  const { amount } = line
  if (line.basis !== basis || amount.type === 'undisclosed') return undefined
  const [min, max] = amount.type === 'exact' ? [amount.value, amount.value] : [amount.min, amount.max]
  if (min === '' || max === '') return undefined
  const ppm = line.unit === 'ppm'
  return { min: percentText(min, ppm, false), max: percentText(max, ppm, true) }
}

/**
 * A material stands for several substances, and combining them is the engine's
 * work, which needs an expansion API the bundled engine does not have.
 */
export function needsExpansion({ lines }: Candidate): boolean {
  return lines.some((line) => line.component.kind === 'material')
}

export interface EvaluationContext {
  substances: Map<string, Substance>
  /** Keyed by substance ID. */
  reviews: Map<string, SubstanceReview>
  input: EvaluationInput
}

/** Input of `classify_mixture_json`. Only confirmed classifications are passed on. */
export function classifyInput(id: string, candidate: Candidate, { reviews, input }: EvaluationContext) {
  return {
    id,
    complete: input.complete,
    state: input.state || undefined,
    kinematic_viscosity_40c: input.viscosity === '' ? undefined : Number(input.viscosity),
    components: candidate.lines.map((line) => ({
      id: line.id,
      basis: line.basis,
      concentration: intervalOf(line, line.basis) ?? { min: '0', max: '100' },
      classifications:
        line.component.kind === 'substance' ? (reviews.get(line.component.substanceId)?.ghs?.classifications ?? {}) : {},
    })),
  }
}

/** Input of `mixture_evaluate_json`. Membership of a PRTR group comes only from a person. */
export function mixtureInput(
  id: string,
  candidate: Candidate,
  { substances, reviews, input }: EvaluationContext,
  asOf: string,
  sha256: string,
) {
  const source = (title: string) => ({
    publisher: 'Entered in Chemilva Studio',
    title,
    url: 'urn:chemilva-studio:input',
    download_url: 'urn:chemilva-studio:input',
    terms_url: 'urn:chemilva-studio:input',
    retrieved_on: asOf,
    sha256,
    attribution: 'User input',
    transformation: 'None',
  })
  const at = (locator: string) => [{ source_id: 'composition', locator: locator || 'entry' }]
  // Every number any substance was confirmed for. A confirmed list is complete,
  // so it also answers "no" for the others; without one the answer is unknown.
  const asked = [...new Set([...reviews.values()].flatMap((r) => r.groups))]
  return {
    id,
    as_of: asOf,
    composition_complete: input.complete,
    components: candidate.lines.map((line) => {
      const substanceId = line.component.kind === 'substance' ? line.component.substanceId : ''
      const substance = substances.get(substanceId)
      const review = reviews.get(substanceId)
      return {
        id: line.id,
        name: substance?.name || 'Undisclosed',
        cas: substance?.cas,
        // Confirming a membership includes the legal form.
        form: review?.groupSource ? 'parent' : 'unknown',
        concentration: intervalOf(line, line.basis),
        basis: line.basis,
        memberships: review?.groupSource
          ? asked.map((group) => ({
              group_id: group,
              state: review.groups.includes(group) ? 'yes' : 'no',
              references: at(review.groupSource),
            }))
          : [],
        relationships: [],
        conversions: [],
        references: at(line.source),
      }
    }),
    facts: Object.entries(input.facts)
      .filter(([, state]) => state !== 'unknown')
      .map(([key, state]) => ({ key, state, references: at(input.factSource) })),
    sources: { composition: source(id) },
  }
}

/** "1-2 34" style entry of PRTR appendix numbers into group IDs; null if unreadable. */
export function parseGroups(text: string): string[] | null {
  const parts = text.split(/[\s,、，]+/).filter(Boolean)
  const groups = parts.map((part) => part.normalize('NFKC').match(/^([12])-(\d{1,4})$/))
  return groups.every((m) => m !== null) ? groups.map((m) => `jp-prtr:appendix-${m![1]}:${m![2]}`) : null
}

export const groupText = (groups: string[]) =>
  groups.map((g) => g.replace(/^jp-prtr:appendix-(\d):/, '$1-')).join(' ')

export const factKeys = [
  'sds_business_transfer',
  'solid_nonpowder_through_handling',
  'designated_substance_sealed',
  'general_consumer_product',
  'recycled_resource',
] as const

export function emptyInput(itemId: string, projectId: string): EvaluationInput {
  return { itemId, projectId, complete: false, state: '', viscosity: '', facts: {}, factSource: '' }
}
