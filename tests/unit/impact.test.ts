import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { initSync, RegulatoryRegistry, sds_assess_changes_json } from '@kent-tokyo/chemilva'
import { beforeAll, describe, expect, it } from 'vitest'
import { assessmentSchema } from '../../src/lib/engine/schema'
import { comparable, identityDocument, latestLists, phaseOf, ruleHits, rulesFrom, snapshotsSchema, type Rule } from '../../src/lib/impact/model'
import { isValidCas } from '../../src/lib/received/extract'

const read = (n: string) => readFileSync(`tests/fixtures/registry-${n}.json`, 'utf8')
const leaf = (cas: string, route = cas) => ({ cas, name: '', route })

beforeAll(() => {
  const wasm = createRequire(import.meta.url).resolve('@kent-tokyo/chemilva/chemilva_wasm_bg.wasm')
  initSync({ module: readFileSync(wasm) })
})

describe('list comparison with the engine', () => {
  const assess = (previous: string, current: string) =>
    assessmentSchema.parse(
      JSON.parse(
        sds_assess_changes_json(
          JSON.stringify([identityDocument('P', [leaf('108-88-3', 'M1'), leaf('108-88-3', 'M2'), leaf('71-43-2')]), identityDocument('Q', [leaf('64-17-5')])]),
          previous,
          current,
        ),
      ),
    )

  it('accepts the fixtures', () => {
    for (const n of ['old', 'new']) new RegulatoryRegistry(read(n)).free()
  })

  it('finds additions, removals and changed conditions, and each route', () => {
    const result = assess(read('old'), read('new'))
    expect(result.changes.map((c) => [c.entry_id, c.kind]).sort()).toEqual([['a', 'removed'], ['b', 'added'], ['t', 'modified']])
    const toluene = result.changes.findIndex((c) => c.entry_id === 't')
    expect(result.affected.filter((a) => a.change === toluene).map((a) => [a.document_id, a.component_id])).toEqual([['P', '0'], ['P', '1']])
    expect(result.affected.some((a) => a.document_id === 'Q')).toBe(false)
  })

  it('compares only different editions of the same regulations', () => {
    const [old, next] = [snapshotsSchema.parse(JSON.parse(read('old'))), snapshotsSchema.parse(JSON.parse(read('new')))]
    expect(comparable(old, next)).toBe(true)
    expect(comparable(old, old)).toBe(false)
    expect(comparable(old, next.map((s) => ({ ...s, law: 'us_tsca' })))).toBe(false)
  })

  it('places a date before, inside and after a period', () => {
    const period = { from: '2027-01-01', until: '2028-01-01' }
    expect(['2026-12-31', '2027-01-01', '2027-12-31', '2028-01-01'].map((d) => phaseOf(period, d))).toEqual(['upcoming', 'inForce', 'inForce', 'ended'])
  })
})

describe('customer rules', () => {
  const mapping = { cas: '0', type: '1', threshold: '2', unit: '3', from: '4', until: '5', note: '' }

  it('reads rows and reports the ones it cannot', () => {
    const { rules, problems } = rulesFrom(
      [
        ['108-88-3', '禁止', '', '', '2027-01-01', ''],
        ['67-64-1', 'threshold', '0.1', '％', '', ''],
        ['', '', '', '', '', ''],
        ['108-88-4', 'report', '', '', '', ''],
        ['67-64-1', 'ban', '', '', '', ''],
        ['67-64-1', 'threshold', 'x', '%', '', ''],
        ['67-64-1', 'report', '', '', '2027-02-01', '2027-01-01'],
      ],
      mapping,
      2,
      isValidCas,
    )
    expect(rules.map((r) => [r.cas, r.type, r.threshold, r.unit])).toEqual([['108-88-3', 'prohibited', '', ''], ['67-64-1', 'threshold', '0.1', '%']])
    expect(problems).toEqual([{ line: 5, problem: 'cas' }, { line: 6, problem: 'type' }, { line: 7, problem: 'threshold' }, { line: 8, problem: 'period' }])
  })

  const rule = (cas: string, type: Rule['type'], from = '', until = ''): Rule => ({ cas, type, threshold: type === 'threshold' ? '1' : '', unit: type === 'threshold' ? '%' : '', from, until, note: '' })
  const products = [{ itemId: 'P', leaves: [leaf('108-88-3', 'M1'), leaf('108-88-3', 'M2')] }]

  it('counts a product once and keeps both routes, only while the rule applies', () => {
    const rules = [rule('108-88-3', 'prohibited', '2027-01-01', '2028-01-01')]
    expect(ruleHits(rules, '2026-12-31', products)).toEqual([])
    expect(ruleHits(rules, '2027-01-01', products)).toEqual([{ itemId: 'P', cas: '108-88-3', outcome: 'prohibited', threshold: '', routes: ['M1', 'M2'] }])
    expect(ruleHits(rules, '2028-01-01', products)).toEqual([])
  })

  it('leaves a threshold to a person', () => {
    expect(ruleHits([rule('108-88-3', 'threshold')], '2027-01-01', products)[0]!.outcome).toBe('manual')
  })

  it('uses the newest list of each customer and name', () => {
    const list = (customer: string, importedAt: string) => ({ customer, name: 'n', importedAt })
    expect(latestLists([list('A', '2'), list('A', '1'), list('B', '1')])).toEqual([list('A', '2'), list('B', '1')])
  })
})
