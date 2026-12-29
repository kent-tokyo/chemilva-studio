import { nameOf } from '@/lib/names'
// Text proposed from registered data, each with the source it came from. Nothing here
// decides a classification or a legal duty; the author confirms every part.
import type { TFunction } from 'i18next'
import type { SdsComponent, SdsDocument, SdsReference, SdsSource } from './model'
import { concentrationOf } from './model'
import type { Line } from '@/lib/composition/model'
import type { Revision, Item, Substance } from '@/lib/db/db'

export interface Candidate {
  text: string
  references: SdsReference[]
}

export interface GhsHit {
  cas: string
  datasetId: string
  source: SdsSource
  classifications: { endpoint: string; raw: string }[]
}

export interface RegulationHit {
  cas: string
  law: string
  legalName: string
  source: SdsSource
}

export interface Candidates {
  product: { id: string; name: string }
  composition: SdsDocument['composition']
  /** Line numbers of the formulation that the composition table could not carry. */
  omitted: number[]
  sections: Record<number, Candidate>
  sources: Record<string, SdsSource>
}

export interface CandidateInput {
  item: Item
  revision: Revision
  /** The engine's totals per substance, where the revision holds materials. */
  expanded?: Line[]
  substances: Map<string, Substance>
  completeConfirmed: boolean
  recordHash: string
  author: string
  today: string
  ghs: GhsHit[]
  regulations: RegulationHit[]
  /** Translator in the document's language. */
  t: TFunction
  /** The document's language, for names that have one. */
  language: string
  lawName: (law: string) => string
}

export const RECORD = 'product-record'

export function buildCandidates(input: CandidateInput): Candidates {
  const { item, revision, substances, t } = input
  const urn = `urn:sha256:${input.recordHash}`
  const sources: Record<string, SdsSource> = {
    [RECORD]: {
      publisher: input.author,
      title: `${item.code} v${revision.number}`,
      url: urn,
      download_url: urn,
      terms_url: urn,
      retrieved_on: input.today,
      sha256: input.recordHash,
      attribution: 'Formulation record entered in Chemilva Studio',
      transformation: 'None',
    },
  }
  const omitted: number[] = []
  const components: SdsComponent[] = []
  ;(input.expanded ?? revision.lines).forEach((line, i) => {
    const concentration = concentrationOf(line)
    const { component } = line
    const base = { id: line.id, concentration: concentration!, references: [{ source_id: RECORD, locator: input.expanded ? 'expanded composition' : `line ${i + 1}` }] }
    const substance = component.kind === 'substance' ? substances.get(component.substanceId) : undefined
    if (concentration && substance) {
      components.push({ ...base, name: nameOf(substance, input.language), cas: substance.cas, identity_note: '' })
    } else if (concentration && component.kind === 'undisclosed') {
      components.push({ ...base, name: component.name || t('sdsDoc.withheldName'), cas: null, identity_note: t('sdsDoc.withheld') })
    } else {
      omitted.push(i + 1)
    }
  })

  const record = [{ source_id: RECORD, locator: 'record' }]
  const sections: Record<number, Candidate> = {
    1: { text: t('sdsDoc.identification', { name: nameOf(item, input.language), code: item.code }), references: record },
  }
  if (components.length > 0) {
    sections[3] = { text: t(omitted.length === 0 ? 'sdsDoc.compositionAll' : 'sdsDoc.compositionPart'), references: record }
  }

  if (input.ghs.length > 0) {
    const references: SdsReference[] = []
    const lines = input.ghs.map((hit) => {
      const id = `ghs-${hit.datasetId}`
      sources[id] = hit.source
      references.push({ source_id: id, locator: `CAS ${hit.cas}` })
      return `CAS ${hit.cas}: ${hit.classifications.map((c) => `${c.endpoint} ${c.raw}`).join('; ')}`
    })
    sections[2] = { text: [t('sdsDoc.componentGhs'), ...lines].join('\n'), references }
  }

  if (input.regulations.length > 0) {
    const references: SdsReference[] = []
    const lines = input.regulations.map((hit, i) => {
      const id = `law-${hit.law}-${i + 1}`
      sources[id] = hit.source
      references.push({ source_id: id, locator: `CAS ${hit.cas}` })
      return `CAS ${hit.cas}: ${input.lawName(hit.law)} — ${hit.legalName}`
    })
    sections[15] = { text: [t('sdsDoc.listed'), ...lines].join('\n'), references }
  }

  return {
    product: { id: item.code, name: nameOf(item, input.language) },
    composition: {
      // With materials, an unknown part may hold more of a listed substance.
      complete:
        input.completeConfirmed && omitted.length === 0 && components.length > 0 && !input.expanded?.some((l) => l.id === 'unknown'),
      components,
    },
    omitted,
    sections,
    sources,
  }
}

export type CandidateKey = 'product' | 'composition' | `section:${number}`

export function candidateValue(c: Candidates, key: CandidateKey): unknown {
  if (key === 'product') return c.product
  if (key === 'composition') return c.composition
  return c.sections[Number(key.slice(8))]?.text ?? ''
}

export function documentValue(d: SdsDocument, key: CandidateKey): unknown {
  if (key === 'product') return { id: d.product.id, name: d.product.name }
  if (key === 'composition') return d.composition
  return d.sections[Number(key.slice(8)) - 1]?.text ?? ''
}

export const candidateKeys = (c: Candidates): CandidateKey[] => [
  'product',
  'composition',
  ...Object.keys(c.sections).map((n) => `section:${Number(n)}` as const),
]

/** Keys whose candidate differs from what the document holds now. */
export const changedKeys = (d: SdsDocument, c: Candidates) =>
  candidateKeys(c).filter((key) => JSON.stringify(documentValue(d, key)) !== JSON.stringify(candidateValue(c, key)))

export function applyCandidates(d: SdsDocument, c: Candidates, keys: CandidateKey[]): SdsDocument {
  const next: SdsDocument = structuredClone(d)
  for (const key of keys) {
    if (key === 'product') next.product = { ...next.product, ...c.product }
    else if (key === 'composition') next.composition = structuredClone(c.composition)
    else {
      const number = Number(key.slice(8))
      const candidate = c.sections[number]
      if (candidate) next.sections[number - 1] = { number, state: 'reported', ...structuredClone(candidate) }
    }
  }
  const used = new Set([...next.sections.flatMap((s) => s.references), ...next.composition.components.flatMap((x) => x.references)].map((r) => r.source_id))
  for (const [id, source] of Object.entries(c.sources)) if (used.has(id)) next.sources[id] = source
  return next
}
