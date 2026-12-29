// Batch behaviour, using the real engine for the answers.
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { initSync } from '@kent-tokyo/chemilva'
import { beforeAll, describe, expect, it } from 'vitest'
import { normalizeCas, toQuery } from '../../src/lib/engine/cas'
import { categoryOf } from '../../src/lib/engine/category'
import { availableLaws, labelsFor, screenItems } from '../../src/lib/engine/screen'
import { buildRows, Cancelled, guessMapping, runBatch, uniqueItems, type Screen } from '../../src/lib/io/batch'
import { decodeText, parseDelimited, toCsv } from '../../src/lib/io/csv'
import { readPasted, toXlsx, readFile, TableError } from '../../src/lib/io/spreadsheet'

beforeAll(() => {
  const wasm = createRequire(import.meta.url).resolve('@kent-tokyo/chemilva/chemilva_wasm_bg.wasm')
  initSync({ module: readFileSync(wasm) })
})

const screen: Screen = async (items, laws, asOf) => ({ outcomes: screenItems(items, laws, asOf), labels: labelsFor(laws) })
const csv = 'code,CAS\n00012,71-43-2\n00013,7732-18-5\n00014,71-43-3\n00015,\n00016,７１－４３－２\n\n00018,71-43-2\n'
const run = (items: ReturnType<typeof uniqueItems>, signal = new AbortController().signal) =>
  runBatch(items, availableLaws(), '2026-12-27', screen, { signal, onProgress: () => {}, chunk: 2 })

describe('normalization', () => {
  it('changes notation only', () => {
    expect(normalizeCas(' ７１－４３－２ ')).toBe('71-43-2')
    expect(normalizeCas('000071‐43‐2')).toBe('71-43-2')
    expect(toQuery('ベンゼン')).toEqual({ name: 'ベンゼン' })
    expect(toQuery('  ')).toBeNull()
  })
})

describe('laws', () => {
  it('offers only regulations with a bundled list', () => {
    expect(availableLaws()).toEqual([
      'jp_prtr', 'jp_ishl', 'jp_ishl_exposure_limit', 'jp_ishl_carcinogen', 'jp_ishl_skin', 'jp_pdscl', 'jp_cscl',
    ])
  })
})

describe('batch', () => {
  const sheet = readPasted(csv)[0]!
  const { rows } = buildRows(sheet, guessMapping(sheet))

  it('keeps every line in order with its own codes', () => {
    expect(rows.map((r) => r.line)).toEqual([2, 3, 4, 5, 6, 7, 8])
    expect(rows.map((r) => r.cells[0])).toEqual(['00012', '00013', '00014', '00015', '00016', '', '00018'])
    expect(rows.map((r) => r.query && 'cas' in r.query && r.query.cas)).toEqual([
      '71-43-2', '7732-18-5', '71-43-3', null, '71-43-2', null, '71-43-2',
    ])
    expect(uniqueItems(rows)).toHaveLength(3)
  })

  it('gives the same answer as a single search', async () => {
    const { outcomes } = await run(uniqueItems(rows))
    const single = screenItems([{ key: 'cas:71-43-2', query: { cas: '71-43-2' } }], availableLaws(), '2026-12-27')[0]
    expect(outcomes.get('cas:71-43-2')).toEqual(single)
    expect(outcomes.get('cas:71-43-3')).toMatchObject({ ok: false, error: 'invalid' })
    const water = outcomes.get('cas:7732-18-5')!
    expect(water.ok && water.results.every((r) => categoryOf(r) !== 'listed')).toBe(true)
  })

  it('does not call absence outside the verified period "not listed"', () => {
    const [outcome] = screenItems([{ key: 'w', query: { cas: '7732-18-5' } }], ['jp_cscl'], '2020-01-01')
    expect(outcome!.ok && categoryOf(outcome.results[0]!)).toBe('insufficient')
  })

  it('delivers nothing after cancel', async () => {
    const controller = new AbortController()
    const slow: Screen = async (...args) => {
      controller.abort()
      return screen(...args)
    }
    await expect(
      runBatch(uniqueItems(rows), ['jp_ishl'], '2026-12-27', slow, { signal: controller.signal, onProgress: () => {}, chunk: 1 }),
    ).rejects.toBeInstanceOf(Cancelled)
  })

  it('marks only the rows of a failed request as failed', async () => {
    let calls = 0
    const flaky: Screen = async (...args) => {
      calls += 1
      if (calls === 1) throw new Error('worker gone')
      return screen(...args)
    }
    const { outcomes } = await runBatch(uniqueItems(rows), ['jp_ishl'], '2026-12-27', flaky, {
      signal: new AbortController().signal, onProgress: () => {}, chunk: 1,
    })
    expect([...outcomes.values()].map((o) => (o.ok ? 'ok' : o.error))).toEqual(['failed', 'ok', 'invalid'])
  })

  it('processes 1,000 rows', async () => {
    const lines = Array.from({ length: 1000 }, (_, i) => `${i},71-43-2`)
    const big = buildRows(readPasted(`id,CAS\n${lines.join('\n')}`)[0]!, { header: true, cas: 1, name: null })
    expect(big.rows).toHaveLength(1000)
    expect(uniqueItems(big.rows)).toHaveLength(1)
  })
})

describe('files', () => {
  it('parses quotes, newlines and Shift_JIS', () => {
    expect(parseDelimited('a,"b,""c""\nd"\r\n1,2', ',')).toEqual([['a', 'b,"c"\nd'], ['1', '2']])
    expect(decodeText(new Uint8Array([0x96, 0xbc, 0x8f, 0xcc]).buffer)).toBe('名称')
  })

  it('writes CSV that cannot run formulas', () => {
    const text = toCsv([['=1+1', '+a', '-b', '@c', 'x,y', 5]])
    expect(text).toBe("\ufeff'=1+1,'+a,'-b,'@c,\"x,y\",5\r\n")
  })

  it('round-trips XLSX as text, keeping leading zeros and formula-like text', async () => {
    const data = await toXlsx([['code', 'note'], ['00012', '=1+1']])
    const [sheet] = await readFile(new File([data], 'a.xlsx'))
    expect(sheet!.rows).toEqual([['code', 'note'], ['00012', '=1+1']])
    const XLSX = await import('xlsx')
    const cell = XLSX.read(data).Sheets.results!.B2 as { t: string; f?: string }
    expect(cell.t).toBe('s')
    expect(cell.f).toBeUndefined()
  })

  it('refuses unreadable and empty input', async () => {
    await expect(readFile(new File(['not a workbook'], 'a.xlsx'))).rejects.toBeInstanceOf(TableError)
    expect(() => readPasted('\n\n')).toThrow(TableError)
  })
})
