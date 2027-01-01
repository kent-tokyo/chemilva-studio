import { describe, expect, it } from 'vitest'
import type { Extraction } from '@/lib/engine/schema'
import { candidates } from '@/lib/received/composition'

type Component = Extraction['components'][number]
const component = (
  state: Component['concentration']['state'],
  bounds: Component['concentration']['bounds'],
  reasons: string[] = [],
  location = 'p.1',
): Component => ({
  name: 'Toluene',
  cas: { state: 'stated', value: '108-88-3' },
  concentration: { state, bounds, written: 'w' },
  sources: [{ index: 3, location, text: 't' }],
  reasons,
})
const read = (c: Component) => candidates({ status: 'needs_review', components: [c], unread: [], reasons: [] })[0]!

describe('candidates from the composition section', () => {
  it('keeps ranges, limits, units and the source line', () => {
    expect(read(component('stated', { min: '10', max: '20', unit: 'percent' }))).toMatchObject({ min: '10', max: '20', unsure: false, line: 3 })
    expect(read(component('stated', { min: null, max: '1', unit: 'mass_percent' }))).toMatchObject({ min: '0', max: '1' })
    expect(read(component('stated', { min: '500', max: '500', unit: 'ppm' }))).toMatchObject({ min: '0.05', max: '0.05' })
    expect(read(component('stated', { min: '1', max: '2', unit: 'volume_percent' }))).toMatchObject({ basis: 'volume_percent' })
  })

  it('fills in nothing the source leaves open', () => {
    expect(read(component('withheld', null, ['concentration_withheld']))).toMatchObject({ min: '', max: '', unsure: false })
    expect(read(component('balance', null, ['concentration_is_balance']))).toMatchObject({ min: '', max: '', unsure: true })
    expect(read(component('stated', { min: '5', max: '5', unit: 'unstated' }, ['no_unit']))).toMatchObject({ min: '', unsure: true })
    expect(read(component('stated', { min: '5', max: '5', unit: 'percent' }, [], 'p.1 (OCR)'))).toMatchObject({ unsure: true })
  })
})
