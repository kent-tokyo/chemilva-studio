// The text of the range search's results, from the real WASM package.
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { classify_mixture_json, initSync } from '@kent-tokyo/chemilva'
import i18next from 'i18next'
import { beforeAll, describe, expect, it } from 'vitest'
import { verdictText } from '../../src/features/scenarios/verdict-text'
import { en } from '../../src/i18n/en'
import { ja } from '../../src/i18n/ja'
import { zhCN } from '../../src/i18n/zhCN'
import { classificationSchema } from '../../src/lib/engine/schema'

beforeAll(async () => {
  const wasm = createRequire(import.meta.url).resolve('@kent-tokyo/chemilva/chemilva_wasm_bg.wasm')
  initSync({ module: readFileSync(wasm) })
  await i18next.init({ lng: 'en', resources: { en: { translation: en }, ja: { translation: ja }, zh: { translation: zhCN } } })
})

const oral = (ranges: { min: string; max: string; ate: number }[]) => {
  const components = ranges.map(({ min, max, ate }, i) => ({
    id: `c${i}`,
    concentration: { min, max },
    basis: 'mass_percent',
    classifications: {},
    ate: { oral: ate },
  }))
  const out = JSON.parse(classify_mixture_json(JSON.stringify({ id: 'm', complete: false, components }), 'clp'))
  return classificationSchema.parse(out.report ?? out).outcomes.find((o) => o.endpoint === 'acute_toxicity_oral')!
}

describe('verdictText', () => {
  it('says why more than 14 ranged components are not calculated', () => {
    const outcome = oral(Array.from({ length: 15 }, () => ({ min: '0', max: '6', ate: 100 })))
    expect(outcome.search?.limit_reached).toBe(true)
    for (const lng of ['en', 'ja', 'zh']) {
      const text = verdictText(i18next.getFixedT(lng), outcome)
      expect(text).toContain('15')
      expect(text).toContain('14')
    }
  })

  it('names the mildest and the most severe result of a range that crosses a limit', () => {
    const outcome = oral([
      { min: '10', max: '20', ate: 140 },
      { min: '20', max: '40', ate: 100000 },
    ])
    expect(verdictText(i18next.getFixedT('en'), outcome)).toBe(
      'Undetermined: the range crosses a limit (mildest: Category 4, most severe: Category 3)',
    )
  })
})
