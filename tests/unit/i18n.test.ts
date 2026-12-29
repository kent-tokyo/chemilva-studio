import { describe, expect, it } from 'vitest'
import { en } from '../../src/i18n/en'
import { ja } from '../../src/i18n/ja'
import { zhCN } from '../../src/i18n/zhCN'
import { defaultLanguage } from '../../src/i18n'

function entries(value: object, prefix = ''): [string, string][] {
  return Object.entries(value).flatMap(([key, child]) =>
    typeof child === 'string' ? [[prefix + key, child]] : entries(child as object, `${prefix}${key}.`),
  )
}
const placeholders = (text: string) => (text.match(/{{\w+}}/g) ?? []).sort()

describe('dictionaries', () => {
  it('default to English', () => expect(defaultLanguage).toBe('en'))

  it.each([['ja', ja], ['zh-CN', zhCN]] as const)('%s has every key, filled, with the same placeholders', (_, dictionary) => {
    const base = entries(en)
    const other = new Map(entries(dictionary))
    expect([...other.keys()].sort()).toEqual(base.map(([k]) => k).sort())
    for (const [key, text] of base) {
      expect(other.get(key), key).toBeTruthy()
      expect(placeholders(other.get(key)!), key).toEqual(placeholders(text))
    }
  })
})
