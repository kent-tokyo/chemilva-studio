// Contract test against the real WASM package, not a mock.
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { initSync, regulatory_label, regulatory_lookup_json } from '@kent-tokyo/chemilva'
import { beforeAll, describe, expect, it } from 'vitest'
import { engineCheck, lookupSchema, matchesExpected } from '../../src/lib/engine/schema'

beforeAll(() => {
  const wasm = createRequire(import.meta.url).resolve('@kent-tokyo/chemilva/chemilva_wasm_bg.wasm')
  initSync({ module: readFileSync(wasm) })
})

const lookup = (cas: string) =>
  lookupSchema.parse(
    JSON.parse(regulatory_lookup_json(JSON.stringify({ cas }), engineCheck.jurisdiction, engineCheck.asOf)),
  )

describe('Chemilva WASM', () => {
  it('returns the expected result for the fixed engine check', () => {
    const result = lookup(engineCheck.query.cas)
    expect(matchesExpected(result)).toBe(true)
    expect(result.sources[0]?.publisher).toContain('NITE')
  })

  it('does not call an unlisted substance out of scope', () => {
    const result = lookup('7732-18-5')
    expect(result.status).toBe('insufficient_information')
    expect(result.reasons).toContain('not_in_source_list')
    expect(matchesExpected(result)).toBe(false)
  })

  it('rejects a wrong CAS check digit', () => {
    expect(() => lookup('71-43-3')).toThrow()
  })

  it('has a display name for the status in the three UI languages', () => {
    for (const lang of ['en', 'ja', 'zh-cn']) expect(regulatory_label('needs_review', lang)).toBeTruthy()
  })
})
