// The parts of the engine's trade and transport answers that the screens show.
import { z } from 'zod'

const source = z.looseObject({
  publisher: z.string().optional(),
  title: z.string(),
  url: z.string().optional(),
  retrieved_on: z.string().optional(),
  amended_as_of: z.string().optional(),
})
export type Source = z.infer<typeof source>

const tariffEntry = z.looseObject({ code: z.string(), name: z.string(), name_en: z.string().nullish(), level: z.string() })
export type TariffEntry = z.infer<typeof tariffEntry>

export const basisSchema = z.looseObject({
  table_id: z.string(),
  direction: z.string(),
  hs_edition: z.string(),
  as_of: z.string(),
  verified_on: z.string(),
  newer_than_verification: z.boolean(),
  sources: z.array(source),
})
export type Basis = z.infer<typeof basisSchema>

export const tariffLookupSchema = z.object({
  state: z.string(),
  code: z.string(),
  entry: tariffEntry.nullish(),
  ancestors: z.array(tariffEntry),
  children: z.array(tariffEntry),
  basis: basisSchema,
})
export type TariffLookup = z.infer<typeof tariffLookupSchema>

export const tariffSearchSchema = z.object({
  state: z.string(),
  total: z.number(),
  matches: z.array(z.looseObject({ code: z.string(), name: z.string(), name_en: z.string().nullish(), level: z.string() })),
  basis: basisSchema,
})
export type TariffSearch = z.infer<typeof tariffSearchSchema>

export const suggestionSchema = z.object({
  status: z.string(),
  candidates: z.array(
    z.looseObject({
      code: z.string(),
      name: z.string(),
      name_en: z.string().nullish(),
      level: z.string(),
      evidence: z.array(z.object({ kind: z.string(), detail: z.string() })),
    }),
  ),
  missing_information: z.array(z.string()),
  notes: z.array(z.object({ kind: z.string(), detail: z.string() })),
  basis: basisSchema,
})
export type Suggestion = z.infer<typeof suggestionSchema>

export const unRowSchema = z.looseObject({
  number: z.string(),
  name: z.string(),
  class: z.string(),
  packing_group: z.string(),
  labels: z.array(z.string()),
  forbidden: z.boolean(),
})
export type UnRow = z.infer<typeof unRowSchema>

export const unRowsSchema = z.object({
  result: z.object({ total: z.number(), truncated: z.boolean(), entries: z.array(unRowSchema) }),
  sources: z.array(source),
  limitation: z.string(),
})
export type UnRows = z.infer<typeof unRowsSchema>

export const segregationSchema = z.object({
  result: z.object({
    assumptions: z.array(z.string()),
    pairs: z.array(z.looseObject({ first: z.string(), second: z.string(), rule: z.string() })),
  }),
  sources: z.array(source),
  limitation: z.string(),
})
export type Segregation = z.infer<typeof segregationSchema>

export const sectionCheckSchema = z.object({
  status: z.string(),
  findings: z.array(z.object({ code: z.string(), field: z.string(), message: z.string() })),
  rows: z.array(unRowSchema),
  source,
  limitation: z.string(),
})
export type SectionCheck = z.infer<typeof sectionCheckSchema>

export const roadSchema = z.object({
  load_id: z.string(),
  items: z.array(
    z.looseObject({
      id: z.string(),
      category: z.string().nullish(),
      class: z.number().nullish(),
      grade: z.string().nullish(),
      designated_quantity: z.number().nullish(),
      multiple: z.string().nullish(),
      cautions: z.array(z.string()),
      coverings: z.array(z.string()),
      missing: z.array(z.string()),
    }),
  ),
  total_multiple: z.string(),
  complete: z.boolean(),
  designated_quantity_measures: z.string(),
  mixed_loading: z.array(z.object({ first: z.string(), second: z.string(), sharing: z.string() })),
  limitations: z.array(z.string()),
  sources: z.array(z.string()),
})
export type RoadReport = z.infer<typeof roadSchema>

export const roadCategories = [
  'oxidizing_solid_type1', 'oxidizing_solid_type2', 'oxidizing_solid_type3', 'phosphorus_sulfides', 'red_phosphorus', 'sulfur',
  'combustible_solid_type1', 'iron_powder', 'combustible_solid_type2', 'flammable_solid', 'potassium', 'sodium', 'alkylaluminium',
  'alkyllithium', 'yellow_phosphorus', 'pyrophoric_water_reactive_type1', 'pyrophoric_water_reactive_type2',
  'pyrophoric_water_reactive_type3', 'special_flammable', 'petroleum1', 'alcohols', 'petroleum2', 'petroleum3', 'petroleum4',
  'animal_vegetable_oil', 'self_reactive_type1', 'self_reactive_type2', 'oxidizing_liquid',
] as const

export const compositionKinds = [
  'substance', 'isomer_mixture', 'aqueous_solution', 'stabilized', 'solution_in_solvent', 'preparation',
] as const

export const reviewKinds = ['hs', 'us49', 'sds14', 'road'] as const
export type ReviewKind = (typeof reviewKinds)[number]

/** What each kind of saved review holds, as JSON text in its `output`. */
export const outputSchemas = {
  hs: z.object({
    adopted: z.object({ code: z.string(), name: z.string() }),
    compared: z.array(z.object({ code: z.string(), name: z.string() })),
    basis: basisSchema,
  }),
  us49: z.object({ lookups: z.array(unRowSchema), segregation: segregationSchema }),
  sds14: sectionCheckSchema,
  road: roadSchema,
}
