// Notifying a substitute name for a trade secret under Japan's ISH Act (in force 2026-04-01;
// docs/sources/sds-masking.md). Whether the conditions are met is stated by a person;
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

export const conditions = ['noSpecialRule', 'noSeriousHazard', 'belowLimit', 'tradeSecret'] as const

export const marks: Record<string, string> = { ja: '営業秘密', en: 'Trade secret', 'zh-CN': '商业秘密' }

export const canWithhold = (d: SdsDocument, c: SdsComponent) =>
  d.jurisdiction === 'JP' && c.concentration.basis === 'mass_percent' && Boolean(c.cas)

/** The content in steps of 10 %, widened so that the true value is always inside. */
export function tenPercentBand(min: number, max: number): { min: number; max: number } {
  const low = Math.min(90, Math.floor(min / 10) * 10)
  const high = Math.ceil(max / 10) * 10
  return { min: low, max: Math.min(100, high > low ? high : low + 10) }
}

export function withhold(
  d: SdsDocument,
  componentId: string,
  substitute: string,
  attestedAt: string,
): { document: SdsDocument; record: Withheld } | null {
  const c = d.composition.components.find((x) => x.id === componentId)
  if (!c || !canWithhold(d, c) || !substitute.trim()) return null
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
    concentration: { ...c.concentration, ...tenPercentBand(record.min, record.max) },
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
