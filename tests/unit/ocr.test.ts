import { describe, expect, it } from 'vitest'
import { findComponents } from '../../src/lib/received/extract'
import { joinRows } from '../../src/lib/received/ocr'

const box = (text: string, left: number, top: number, right: number, bottom: number) => ({
  text,
  quad: [
    { x: left, y: top },
    { x: right, y: top },
    { x: right, y: bottom },
    { x: left, y: bottom },
  ],
})

describe('recognised text', () => {
  it('puts the cells of a table row on one line, left to right', () => {
    const rows = joinRows([box('10-20%', 500, 102, 580, 122), box('108-88-3', 300, 100, 400, 120), box('トルエン', 10, 101, 90, 121), box('次の行', 10, 140, 70, 160)])
    expect(rows).toEqual([
      { text: 'トルエン\t108-88-3\t10-20%', box: [10, 100, 580, 122] },
      { text: '次の行', box: [10, 140, 70, 160] },
    ])
  })

  it('joins close pieces without a space between Japanese characters only', () => {
    expect(joinRows([box('製品名', 0, 0, 60, 20), box('希釈剤', 65, 0, 120, 20), box('A', 125, 0, 135, 20)])[0]!.text).toBe('製品名希釈剤 A')
  })

  it('leaves out boxes that could not be read', () => {
    expect(joinRows([box(' ', 0, 0, 10, 10), { text: 'x', quad: [] }])).toEqual([])
  })

  it('is never taken over in bulk', () => {
    const [found] = findComponents([{ location: 'p.1 (OCR)', text: 'Toluene 108-88-3 10-20%' }])
    expect(found).toMatchObject({ cas: '108-88-3', min: '10', max: '20', unsure: true })
  })
})
