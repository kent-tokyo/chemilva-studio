import { en } from '@/i18n/en'
import { ja } from '@/i18n/ja'
import { zhCN } from '@/i18n/zhCN'

const every = (key: 'code' | 'name') => [en, ja, zhCN].map((dictionary) => dictionary.formulation[key])

/** Column names of the two built-in columns, so a file exported in one language imports in another. */
export const builtInLabels = { code: every('code'), name: every('name') }
