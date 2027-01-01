import { z } from 'zod'
import type { CompositionInput } from '@/lib/composition/expansion'
import type { HandledInput } from '@/lib/reports/handled'
import { bases } from '@/lib/composition/model'
import type { Query } from './cas'

const sourceSchema = z.looseObject({
  publisher: z.string(),
  title: z.string(),
  url: z.string(),
  retrieved_on: z.string(),
})

/** Result of `regulatory_lookup_json` (PRTR/SDS list). */
export const lookupSchema = z.looseObject({
  query: z.looseObject({ cas: z.string().optional() }),
  jurisdiction: z.string(),
  as_of: z.string(),
  snapshot_id: z.string(),
  status: z.string(),
  reasons: z.array(z.string()),
  matches: z.array(
    z.looseObject({
      cas: z.string().nullable(),
      name: z.string(),
      designations: z.array(
        z.looseObject({ category: z.string(), legal_name: z.string(), management_number: z.string() }),
      ),
    }),
  ),
  sources: z.array(sourceSchema),
})

/** Result of `RegulatoryRegistry.screen`. */
export const screeningSchema = z.looseObject({
  law: z.string(),
  as_of: z.string(),
  status: z.string(),
  reasons: z.array(z.string()),
  matches: z.array(
    z.looseObject({
      entry: z.looseObject({
        names: z.array(z.string()),
        cas_numbers: z.array(z.string()),
        legal_name: z.string(),
        designation: z.string(),
        codes: z.record(z.string(), z.string()),
        notes: z.string().nullish(),
        effective: z.looseObject({ from: z.string().nullish(), until: z.string().nullish() }),
        source_locator: z.string().nullish(),
      }),
    }),
  ),
  snapshot_ids: z.array(z.string()),
  sources: z.array(sourceSchema),
})

export type Lookup = z.infer<typeof lookupSchema>
export type Source = z.infer<typeof sourceSchema>

export interface LawMatch {
  legalName: string
  names: string[]
  cas: string[]
  designation: string
  details: [string, string][]
}

export interface LawResult {
  law: string
  status: string
  reasons: string[]
  matches: LawMatch[]
  dataVersions: string[]
  sources: Source[]
}

export type ScreenOutcome =
  | { key: string; ok: true; results: LawResult[] }
  | { key: string; ok: false; error: 'invalid' | 'failed'; message: string }

export type Labels = Record<'en' | 'ja' | 'zh-CN', string>
export type LabelMap = Record<string, Labels>

/** Every law code the engine knows. It cannot list the bundled ones, so each is probed. */
export const lawCodes = [
  'jp_prtr',
  'jp_ishl',
  'jp_ishl_exposure_limit',
  'jp_ishl_carcinogen',
  'jp_ishl_skin',
  'jp_pdscl',
  'jp_cscl',
  'eu_reach',
  'eu_clp',
  'us_tsca',
  'cn_iecsc',
  'cn_hazchem',
  'kr_kreach',
] as const

/** Editions the user imported, for laws the engine bundles no list for. */
export interface OwnLists {
  /** A registry snapshot array, as text. */
  json: string
  laws: string[]
}

export interface ScreenItem {
  key: string
  query: Query
}

const verdict = z.object({
  state: z.enum(['classified', 'not_classified', 'undetermined']),
  category: z.string().optional(),
  reason: z.string().optional(),
  detail: z.string().optional(),
  at_lower: z.string().nullable().optional(),
  at_upper: z.string().nullable().optional(),
})
/** Most components with a concentration range the engine searches for acute toxicity. */
export const ENGINE_RANGE_LIMIT = 14

/** Absent when every concentration is a single value. */
const search = z.object({
  ranged_components: z.number(),
  points_evaluated: z.number(),
  limit_reached: z.boolean(),
  total_limited: z.boolean(),
})

export const classificationSchema = z.object({
  outcomes: z.array(
    z.object({
      endpoint: z.string(),
      verdict,
      rule: z.string(),
      cutoffs: z.array(z.string()),
      contributions: z.array(z.object({ component_id: z.string(), category: z.string() })),
      search: search.optional(),
    }),
  ),
  requires_testing: z.array(z.string()),
  not_evaluated: z.array(z.string()),
})
export type Classification = z.infer<typeof classificationSchema>
export type Verdict = z.infer<typeof verdict>

const assessment = z.object({
  rule_id: z.string(),
  rule: z.object({ title: z.string(), target: z.object({ kind: z.string(), id: z.string().optional() }) }),
  status: z.string(),
  total: z.object({ min: z.string(), max: z.string() }),
  threshold: z.object({ value: z.string() }),
  reasons: z.array(z.string()),
})
export const mixtureReportSchema = z.object({
  ruleset_id: z.string(),
  as_of: z.string(),
  assessments: z.array(assessment),
})
export type MixtureReport = z.infer<typeof mixtureReportSchema>

/** A lookup in the user's own datasets. */
export const ghsLookupSchema = z.object({
  state: z.string(),
  matches: z.array(
    z.object({
      dataset_id: z.string(),
      record: z.object({
        id: z.string(),
        names: z.array(z.string()),
        classifications: z.array(z.object({ endpoint: z.string(), raw: z.string(), state: z.string() })),
      }),
    }),
  ),
  conflicting_endpoints: z.array(z.string()),
})
export type GhsLookup = z.infer<typeof ghsLookupSchema>

export const sdsReportSchema = z.object({
  outcome: z.enum(['passed', 'needs_review', 'failed', 'not_evaluated']),
  checks: z.array(z.object({ area: z.string(), outcome: z.string(), reasons: z.array(z.string()) })),
  findings: z.array(
    z.object({ area: z.string(), code: z.string(), path: z.string(), level: z.enum(['error', 'warning', 'info']), message: z.string() }),
  ),
})
export type SdsReport = z.infer<typeof sdsReportSchema>

const pathValue = z.object({ path: z.string(), value: z.string() })
export const toMhlwSchema = z.object({ mhlw: z.record(z.string(), z.unknown()), not_written: z.array(pathValue) })
export const fromMhlwSchema = z.object({
  document: z.record(z.string(), z.unknown()),
  assumed: z.array(z.unknown()),
  text_only: z.array(pathValue),
})

export const sdsDiffSchema = z.object({
  changes: z.array(
    z.object({ area: z.string(), code: z.string(), path: z.string(), old: z.string().nullable(), new: z.string().nullable() }),
  ),
})
export type SdsChange = z.infer<typeof sdsDiffSchema>['changes'][number]

export const assessmentSchema = z.object({
  changes: z.array(
    z.object({
      law: z.string(),
      entry_id: z.string(),
      kind: z.enum(['added', 'removed', 'modified']),
      legal_name: z.string(),
      cas_numbers: z.array(z.string()),
    }),
  ),
  manual: z.array(z.number()),
  affected: z.array(z.object({ document_id: z.string(), component_id: z.string(), change: z.number() })),
})
export type RawAssessment = z.infer<typeof assessmentSchema>

const interval = z.object({ min: z.string(), max: z.string() })
const share = z.object({
  total: interval,
  uncertain: z.boolean(),
  paths: z.array(
    z.object({ items: z.array(z.string()), interval, uncertain: z.boolean(), reasons: z.array(z.string()) }),
  ),
})

export const expansionSchema = z.object({
  product: z.string(),
  basis: z.enum(bases),
  substances: z.array(share.extend({ cas: z.string() })),
  /** A substance may also be part of this, so totals are not upper limits while it is present. */
  unknown: share.nullable().optional(),
})
export type Expansion = z.infer<typeof expansionSchema>

export const handledSchema = z.object({
  fiscal_year: z.number(),
  reasons: z.array(z.string()),
  substances: z.array(
    z.object({
      cas: z.string(),
      designation: z.object({ ordinance_number: z.string(), category: z.string(), legal_name: z.string() }),
      status: z.string(),
      reasons: z.array(z.string()),
      handled_kg: z.object({ min: z.string(), max: z.string().nullable() }).nullable(),
      threshold_percent: z.string(),
    }),
  ),
  unknown_items: z.array(z.string()),
  not_in_source_list: z.array(z.string()),
  limitations: z.array(z.string()),
})
export type HandledReport = z.infer<typeof handledSchema>

const sourceLineSchema = z.object({ index: z.number(), location: z.string(), text: z.string() })

/** Result of `sds_extract_json`: the composition section, read line by line. */
export const extractionSchema = z.object({
  status: z.enum(['complete', 'needs_review', 'no_composition']),
  components: z.array(
    z.object({
      name: z.string(),
      cas: z.object({ state: z.enum(['stated', 'invalid', 'withheld', 'not_stated']), value: z.string().nullable() }),
      concentration: z.object({
        state: z.enum(['stated', 'balance', 'withheld', 'not_stated', 'ambiguous']),
        bounds: z
          .object({
            min: z.string().nullable(),
            max: z.string().nullable(),
            unit: z.enum(['mass_percent', 'volume_percent', 'mole_percent', 'percent', 'ppm', 'unstated']),
          })
          .nullable(),
        written: z.string(),
      }),
      sources: z.array(sourceLineSchema),
      reasons: z.array(z.string()),
    }),
  ),
  unread: z.array(sourceLineSchema),
  reasons: z.array(z.string()),
})
export type Extraction = z.infer<typeof extractionSchema>

export type EngineCall =
  | { type: 'extract'; lines: { location: string; text: string }[] }
  | { type: 'hs'; direction: 'import' | 'export'; op: 'search' | 'lookup' | 'suggest'; value: string; asOf: string }
  | { type: 'handled'; input: HandledInput }
  | { type: 'statements'; codes: string[]; lang: 'ja' | 'en' }
  | { type: 'us49'; request: string }
  | { type: 'us49Sds'; document: string }
  | { type: 'road'; load: string }
  | { type: 'assess'; documents: string; previous: string; current: string }
  | { type: 'snapshots'; json: string }
  | { type: 'sdsCompare'; before: string; after: string }
  | { type: 'sdsValidate' | 'sdsRoundtrip' | 'sdsToMhlw' | 'sdsFromMhlw'; json: string }
  | { type: 'lookup'; query: Query; jurisdiction: string; asOf: string }
  | { type: 'laws' }
  | { type: 'classify'; mixture: unknown; ruleBook: 'jis' | 'clp' }
  | { type: 'mixture'; mixture: unknown; asOf: string }
  | { type: 'ghsCheck'; datasets: string }
  | { type: 'ghsLookup'; datasets: string; cas: string[]; jurisdiction: string; asOf: string }
  | { type: 'expand'; input: CompositionInput }
  | { type: 'screen'; items: ScreenItem[]; laws: string[]; asOf: string; own?: OwnLists }

export type EngineRequest = EngineCall & { id: number }

export type EngineResponse =
  | { id: number; ok: true; data: unknown; labels: LabelMap }
  | { id: number; ok: false; message: string }

/** The fixed input of the engine check, from Chemilva's published examples. */
export const engineCheck = { query: { cas: '71-43-2' }, jurisdiction: 'JP', asOf: '2026-12-27' }

export function matchesExpected(result: Lookup): boolean {
  return (
    result.status === 'needs_review' &&
    result.as_of === engineCheck.asOf &&
    result.matches.length === 1 &&
    result.matches[0]?.cas === '71-43-2' &&
    result.matches[0]?.name === 'ベンゼン'
  )
}
