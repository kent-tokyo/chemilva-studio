// Contract with the engine: what Studio parses is what the WASM really answers.
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { check_jp_road_transport_json, HsTable, initSync, us49_transport_json } from '@kent-tokyo/chemilva'
import { beforeAll, describe, expect, it } from 'vitest'
import { roadSchema, segregationSchema, suggestionSchema, tariffLookupSchema, unRowsSchema } from '../../src/lib/trade/schema'

beforeAll(() => {
  const wasm = createRequire(import.meta.url).resolve('@kent-tokyo/chemilva/chemilva_wasm_bg.wasm')
  initSync({ module: readFileSync(wasm) })
})

describe('tariff table', () => {
  const lookup = (code: string, asOf = '2026-12-29') => tariffLookupSchema.parse(JSON.parse(new HsTable('import').lookup(code, asOf)))

  it('says a chapter is not held instead of answering', () => {
    expect(lookup('7208').state).toBe('out_of_scope')
  })

  it('flags a date after the table was verified', () => {
    expect(lookup('290230', '2027-01-05').basis.newer_than_verification).toBe(true)
  })

  it('offers several candidates, or says what is missing, and never one unasked', () => {
    const result = suggestionSchema.parse(JSON.parse(new HsTable('import').suggest(JSON.stringify({ cas: '1330-20-7', direction: 'import', as_of: '2026-12-29' }))))
    expect(['multiple_candidates', 'needs_information']).toContain(result.status)
  })
})

describe('transport', () => {
  const us = (request: object) => JSON.parse(us49_transport_json(JSON.stringify(request)))

  it('has no entry for an unknown UN number', () => {
    expect(unRowsSchema.parse(us({ op: 'lookup', number: 'UN9999' })).result.total).toBe(0)
  })

  it('compares each pair of a load', () => {
    const report = segregationSchema.parse(
      us({ op: 'segregation', mode: 'highway', packages: [{ id: 'a', number: 'UN1294' }, { id: 'b', number: 'UN1830' }] }),
    )
    expect(report.result.pairs).toHaveLength(1)
  })

  it('totals the designated quantity of a road load', () => {
    const report = roadSchema.parse(
      JSON.parse(check_jp_road_transport_json(JSON.stringify({ id: 'l', items: [{ id: '1', category: 'petroleum1', quantity: '300', unit: 'l', water_soluble: false }] }))),
    )
    expect(report.total_multiple).toBe('1.5')
  })
})
