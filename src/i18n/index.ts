import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'
import { en } from './en'
import { ja } from './ja'
import { zhCN } from './zhCN'

export const languages = [
  { code: 'en', label: 'English' },
  { code: 'ja', label: '日本語' },
  { code: 'zh-CN', label: '简体中文' },
] as const

export type Language = (typeof languages)[number]['code']
export const defaultLanguage: Language = 'en'

export function isLanguage(value: unknown): value is Language {
  return languages.some((l) => l.code === value)
}

export async function initI18n(language: Language) {
  document.documentElement.lang = language
  await i18n.use(initReactI18next).init({
    lng: language,
    fallbackLng: defaultLanguage,
    resources: { en: { translation: en }, ja: { translation: ja }, 'zh-CN': { translation: zhCN } },
    interpolation: { escapeValue: false },
  })
  i18n.on('languageChanged', (lng) => {
    document.documentElement.lang = lng
  })
}

export default i18n
