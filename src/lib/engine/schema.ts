import { z } from 'zod'

export const lookupSchema = z.looseObject({
  query: z.looseObject({ cas: z.string().optional() }),
  jurisdiction: z.string(),
  as_of: z.string(),
  snapshot_id: z.string(),
  status: z.string(),
  reasons: z.array(z.string()),
  matches: z.array(z.looseObject({ cas: z.string().nullable(), name: z.string() })),
  sources: z.array(
    z.looseObject({ publisher: z.string(), title: z.string(), url: z.string(), retrieved_on: z.string() }),
  ),
})

export type Lookup = z.infer<typeof lookupSchema>

export type Labels = Record<'en' | 'ja' | 'zh-CN', string>

export interface EngineRequest {
  id: number
  query: { cas: string }
  jurisdiction: string
  asOf: string
}

export type EngineResponse =
  | { id: number; ok: true; json: string; statusLabels: Labels; reasonLabels: Labels[] }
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
