import { z } from 'zod'
import type { CompositionInput } from '@/lib/composition/expansion'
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
  'kr_kreach',
] as const

export interface ScreenItem {
  key: string
  query: Query
}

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

export type EngineCall =
  | { type: 'lookup'; query: Query; jurisdiction: string; asOf: string }
  | { type: 'laws' }
  | { type: 'expand'; input: CompositionInput }
  | { type: 'screen'; items: ScreenItem[]; laws: string[]; asOf: string }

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
