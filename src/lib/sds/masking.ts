// Withholding a trade secret under Japan's ISH Act or US 29 CFR 1910.1200(i)
// (docs/sources/sds-masking.md). Whether the conditions are met is stated by a person;
// nothing here judges them.
import type { SdsComponent, SdsDocument } from './model'

export interface Withheld {
  componentId: string
  substitute: string
  /** What the document held before: the record the Act requires to be kept. */
  name: string
  cas: string
  note: string
  min: number
  max: number
  attestedAt: string
}

/** What the author states before withholding, per jurisdiction. */
export const conditions = {
  JP: ['noSpecialRule', 'noSeriousHazard', 'belowLimit', 'tradeSecret'],
  US: ['supportable', 'effectsDisclosed', 'willDisclose'],
} as const

export const marks: Record<string, string> = { ja: '営業秘密', en: 'Trade secret', 'zh-CN': '商业秘密' }

export const canWithhold = (d: SdsDocument, c: SdsComponent) =>
  (d.jurisdiction === 'JP' || d.jurisdiction === 'US') && c.concentration.basis === 'mass_percent' && Boolean(c.cas)

/** The content in steps of 10 %, widened so that the true value is always inside. */
export function tenPercentBand(min: number, max: number): { min: number; max: number } {
  const low = Math.min(90, Math.floor(min / 10) * 10)
  const high = Math.ceil(max / 10) * 10
  return { min: low, max: Math.min(100, high > low ? high : low + 10) }
}

/** 29 CFR 1910.1200(i)(1)(iv)(A) to (M). */
const prescribed: [number, number][] = [
  [0.1, 1], [0.5, 1.5], [1, 5], [3, 7], [5, 10], [7, 13], [10, 30],
  [15, 40], [30, 60], [45, 70], [60, 80], [65, 85], [80, 100],
]

/**
 * The narrowest prescribed range that holds the content, or two consecutive ones of (A) to (G)
 * combined, per (i)(1)(v). Null when the rule offers none.
 */
export function prescribedRange(min: number, max: number): { min: number; max: number } | null {
  const holds = ([low, high]: [number, number]) => low <= min && max <= high
  const narrowest = (ranges: [number, number][]) => ranges.filter(holds).sort((a, b) => a[1] - a[0] - (b[1] - b[0]))[0]
  const combined = prescribed
    .slice(0, 6)
    .map(([low], i): [number, number] => [low, prescribed[i + 1]![1]])
    // Neither of the two may lie entirely outside the actual content.
    .filter((_, i) => min <= prescribed[i]![1] && max >= prescribed[i + 1]![0])
  const found = narrowest(prescribed) ?? narrowest(combined)
  return found ? { min: found[0], max: found[1] } : null
}

/** The content to show: null when the jurisdiction's rule has no range for it. */
export const shownRange = (jurisdiction: string, min: number, max: number) =>
  jurisdiction === 'US' ? prescribedRange(min, max) : tenPercentBand(min, max)

export function withhold(
  d: SdsDocument,
  componentId: string,
  substitute: string,
  attestedAt: string,
): { document: SdsDocument; record: Withheld } | null {
  const c = d.composition.components.find((x) => x.id === componentId)
  if (!c || !canWithhold(d, c) || !substitute.trim()) return null
  const shown = shownRange(d.jurisdiction, c.concentration.min, c.concentration.max)
  const record: Withheld = {
    componentId,
    substitute: substitute.trim(),
    name: c.name,
    cas: c.cas!,
    note: c.identity_note,
    min: c.concentration.min,
    max: c.concentration.max,
    attestedAt,
  }
  const masked: SdsComponent = {
    ...c,
    name: record.substitute,
    cas: null,
    identity_note: marks[d.language] ?? marks.en!,
    // Without a prescribed range only the identity is withheld; the exact content stays.
    concentration: { ...c.concentration, ...shown },
  }
  return {
    record,
    document: { ...d, composition: { ...d.composition, components: d.composition.components.map((x) => (x.id === componentId ? masked : x)) } },
  }
}

export function reveal(d: SdsDocument, record: Withheld): SdsDocument {
  const components = d.composition.components.map((c) =>
    c.id === record.componentId
      ? { ...c, name: record.name, cas: record.cas, identity_note: record.note, concentration: { ...c.concentration, min: record.min, max: record.max } }
      : c,
  )
  return { ...d, composition: { ...d.composition, components } }
}

/** Withheld CAS numbers and names still written somewhere in the document. */
export function leaksOf(d: SdsDocument, withheld: Withheld[]): string[] {
  const text = JSON.stringify(d).normalize('NFKC').toLowerCase()
  const found = withheld.flatMap(({ cas, name, substitute }) => {
    const number = new RegExp(`(?<![\\d-])${cas}(?![\\d-])`)
    const own = name.normalize('NFKC').toLowerCase()
    // A substitute that contains part of the name is the author's choice of masking.
    const bare = text.split(substitute.normalize('NFKC').toLowerCase()).join(' ')
    return [...(number.test(text) ? [cas] : []), ...(own.length >= 3 && own !== cas && bare.includes(own) ? [name] : [])]
  })
  return [...new Set(found)]
}
