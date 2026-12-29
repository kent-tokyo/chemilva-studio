import { readFileSync } from 'node:fs'
import { composition_expand_json, initSync } from '@kent-tokyo/chemilva'
import { beforeAll, describe, expect, it } from 'vitest'
import { toCompositionInput, type ExpandableRevision } from '../../src/lib/composition/expansion'
import { newLine, type Amount, type Component } from '../../src/lib/composition/model'
import { expansionSchema } from '../../src/lib/engine/schema'

beforeAll(() => {
  initSync({ module: readFileSync('node_modules/@kent-tokyo/chemilva/chemilva_wasm_bg.wasm') })
})

const line = (component: Component, value: string | Amount) => ({
  ...newLine('mass_percent'),
  component,
  amount: typeof value === 'string' ? ({ type: 'exact', value } as const) : value,
})
const cas = new Map([
  ['a', '108-88-3'],
  ['b', '67-64-1'],
  ['g', '71-43-2'],
])
const sub = (substanceId: string): Component => ({ kind: 'substance', substanceId })
const material = (revisionId: string): Component => ({ kind: 'material', revisionId })
const revisions = new Map<string, ExpandableRevision>(
  [
    { id: 'A', basis: 'mass_percent' as const, lines: [line(sub('a'), '70'), line(sub('b'), '30')] },
    { id: 'B', basis: 'mass_percent' as const, lines: [line(sub('a'), '20'), line(sub('g'), '80')] },
  ].map((r) => [r.id, r]),
)
const run = (lines: ExpandableRevision['lines']) => {
  const input = toCompositionInput({ id: 'P', basis: 'mass_percent', lines }, revisions, cas)
  return expansionSchema.parse(JSON.parse(composition_expand_json(JSON.stringify(input))))
}
const totals = (lines: ExpandableRevision['lines']) =>
  Object.fromEntries(run(lines).substances.map((s) => [s.cas, [s.total.min, s.total.max]]))

describe('expansion with the real engine', () => {
  it('gives α 50 %, β 18 % and γ 32 %', () => {
    const lines = [line(material('A'), '60'), line(material('B'), '40')]
    expect(totals(lines)).toEqual({
      '108-88-3': ['50', '50'],
      '67-64-1': ['18', '18'],
      '71-43-2': ['32', '32'],
    })
    expect(run(lines).unknown ?? null).toBeNull()
  })

  it('never reads an undisclosed or blank amount as zero', () => {
    const result = run([line(sub('a'), { type: 'undisclosed' }), line(sub('b'), '')])
    for (const substance of result.substances) {
      expect(substance.total).toEqual({ min: '0', max: '100' })
      expect(substance.uncertain).toBe(true)
    }
  })

  it('converts ppm by moving the decimal point', () => {
    const ppm = { ...line(sub('a'), '500'), unit: 'ppm' as const }
    expect(totals([ppm])['108-88-3']).toEqual(['0.05', '0.05'])
  })
})
