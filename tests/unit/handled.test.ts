import { readFileSync } from 'node:fs'
import { beforeAll, describe, expect, it } from 'vitest'
import { initSync, prtr_handled_json } from '@kent-tokyo/chemilva'
import { handledSchema } from '../../src/lib/engine/schema'
import { toHandledInput } from '../../src/lib/reports/handled'

beforeAll(() => {
  initSync({ module: readFileSync('node_modules/@kent-tokyo/chemilva/chemilva_wasm_bg.wasm') })
})

const line = (cas: string, value: string) => ({
  id: cas,
  component: { kind: 'substance' as const, substanceId: cas },
  amount: { type: 'exact' as const, value },
  unit: 'percent' as const,
  basis: 'mass_percent' as const,
  source: '',
})
const revisions = new Map([['r1', { id: 'r1', basis: 'mass_percent' as const, lines: [line('108-88-3', '70'), line('7732-18-5', '30')] }]])
const casOf = new Map([['108-88-3', '108-88-3'], ['7732-18-5', '7732-18-5']])
const run = (quantity: string, unit: 'kg' | 'L') => {
  const issued = [{ revisionId: 'r1', dimension: unit === 'kg' ? ('mass' as const) : ('volume' as const), quantity, unit, moves: [] }]
  return handledSchema.parse(JSON.parse(prtr_handled_json(JSON.stringify(toHandledInput(2026, issued, revisions, casOf)))))
}

describe('the engine splits issued quantities into listed substances', () => {
  it('counts mass', () => {
    const report = run('30', 'kg')
    expect(report.substances.find((s) => s.cas === '108-88-3')?.handled_kg).toEqual({ min: '21', max: '21' })
    expect(report.not_in_source_list).toEqual(['7732-18-5'])
  })

  it('does not assume a density for a volume', () => {
    expect(run('30', 'L').substances[0]?.reasons).toContain('density_missing')
  })
})
