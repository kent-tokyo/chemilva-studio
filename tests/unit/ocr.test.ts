import { describe, expect, it } from 'vitest'
import { findComponents } from '../../src/lib/received/extract'
import { joinCjk } from '../../src/lib/received/ocr'

describe('recognised text', () => {
  it('loses the spaces put between Japanese characters only', () => {
    expect(joinCjk('製 品 名 ： 希 釈 剤 A 100 %')).toBe('製品名：希釈剤 A 100 %')
  })

  it('is never taken over in bulk', () => {
    const [found] = findComponents([{ location: 'p.1 (OCR)', text: 'Toluene 108-88-3 10-20%' }])
    expect(found).toMatchObject({ cas: '108-88-3', min: '10', max: '20', unsure: true })
  })
})
