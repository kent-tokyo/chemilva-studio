// The SDS document is Chemilva's `Document` (chemilva-sds, schema 1; 2 adds `details`).
// Studio edits it; consistency checks and format conversion are done by the engine.
import { z } from 'zod'
import type { Line } from '@/lib/composition/model'

export const sectionStates = ['reported', 'not_available', 'not_applicable'] as const
export const documentLanguages = ['ja', 'en', 'zh-CN'] as const
export type DocumentLanguage = (typeof documentLanguages)[number]

const referenceSchema = z.strictObject({ source_id: z.string(), locator: z.string() })
const componentSchema = z.strictObject({
  id: z.string(),
  name: z.string(),
  cas: z.string().nullable(),
  identity_note: z.string(),
  concentration: z.strictObject({ min: z.number(), max: z.number(), basis: z.enum(['mass_percent', 'volume_percent', 'mole_percent']) }),
  references: z.array(referenceSchema),
})
const sectionSchema = z.strictObject({
  number: z.number().int(),
  state: z.enum(sectionStates),
  text: z.string(),
  references: z.array(referenceSchema),
})
const sourceSchema = z.looseObject({
  publisher: z.string(),
  title: z.string(),
  url: z.string(),
  download_url: z.string(),
  terms_url: z.string(),
  retrieved_on: z.string(),
  sha256: z.string(),
  attribution: z.string(),
  transformation: z.string(),
})
const propertySchema = z.looseObject({
  section: z.number().int(),
  name: z.string(),
  kind: z.enum(['measured', 'calculated', 'predicted', 'not_available']),
  value: z.string().nullable().optional(),
  unit: z.string().nullable().optional(),
  conditions: z.string(),
  method: z.string().nullable().optional(),
  references: z.array(referenceSchema),
})

/** Members Studio does not edit (GHS records, claims, details) are carried unchanged. */
export const documentSchema = z.looseObject({
  schema_version: z.number().int(),
  id: z.string(),
  revision: z.string(),
  issued_on: z.string(),
  supersedes: z.string().nullable(),
  language: z.string(),
  jurisdiction: z.string(),
  product: z.strictObject({ id: z.string(), name: z.string(), cas: z.string().nullable(), recommended_uses: z.string() }),
  supplier: z.strictObject({ name: z.string(), address: z.string(), contact: z.string(), emergency_contact: z.string() }),
  composition: z.strictObject({ complete: z.boolean(), components: z.array(componentSchema) }),
  sections: z.array(sectionSchema),
  properties: z.array(propertySchema),
  ghs: z.array(z.unknown()),
  regulations: z.array(z.unknown()),
  sources: z.record(z.string(), sourceSchema),
})

export type SdsDocument = z.infer<typeof documentSchema>
export type SdsSection = SdsDocument['sections'][number]
export type SdsComponent = SdsDocument['composition']['components'][number]
export type SdsReference = SdsSection['references'][number]
export type SdsSource = SdsDocument['sources'][string]
export type SdsProperty = SdsDocument['properties'][number]

export function emptyDocument(id: string, language: DocumentLanguage, jurisdiction: string, today: string): SdsDocument {
  return {
    schema_version: 1,
    id,
    revision: '1',
    issued_on: today,
    supersedes: null,
    language,
    jurisdiction,
    product: { id: '', name: '', cas: null, recommended_uses: '' },
    supplier: { name: '', address: '', contact: '', emergency_contact: '' },
    composition: { complete: false, components: [] },
    // Nothing is known yet; an empty text keeps the engine from accepting it.
    sections: Array.from({ length: 16 }, (_, i) => ({ number: i + 1, state: 'not_available' as const, text: '', references: [] })),
    properties: [],
    ghs: [],
    regulations: [],
    sources: {},
  }
}

export type SectionStatus = 'empty' | (typeof sectionStates)[number]
export const statusOf = (s: SdsSection): SectionStatus => (s.text.trim() === '' ? 'empty' : s.state)

/** A decimal string times 10^-shift as a number, or null if it needs more than 9 decimals. */
function percent(value: string, ppm: boolean): number | null {
  const [whole = '', fraction = ''] = value.split('.')
  let digits = whole + fraction
  let places = fraction.length + (ppm ? 4 : 0)
  while (places > 0 && digits.endsWith('0')) {
    digits = digits.slice(0, -1)
    places -= 1
  }
  if (places > 9) return null
  digits = digits.padStart(places + 1, '0')
  return Number(places === 0 ? digits : `${digits.slice(0, -places)}.${digits.slice(-places)}`)
}

export function concentrationOf(line: Line): SdsComponent['concentration'] | null {
  const { amount } = line
  if (amount.type === 'undisclosed') return null
  const [min, max] = amount.type === 'exact' ? [amount.value, amount.value] : [amount.min, amount.max]
  if (min === '' || max === '') return null
  const low = percent(min, line.unit === 'ppm')
  const high = percent(max, line.unit === 'ppm')
  return low === null || high === null ? null : { min: low, max: high, basis: line.basis }
}

export function formatConcentration(c: SdsComponent['concentration']): string {
  return c.min === c.max ? `${c.min}` : `${c.min} – ${c.max}`
}

/** The part of the document a finding's path points at. */
export function targetOf(path: string): 'header' | 'sources' | number {
  const [head, second] = path.split('.')
  if (head === 'sections') return Number(second) || 1
  if (head === 'composition') return 3
  if (head === 'ghs') return 2
  if (head === 'regulations') return 15
  if (head === 'sources') return 'sources'
  if (head === 'properties') return 9
  return 'header'
}
