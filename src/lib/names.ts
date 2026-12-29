import i18n, { languages, type Language } from '@/i18n'

/** A text per UI language; a missing language is simply absent. */
export type Names = Partial<Record<Language, string>>
export type CustomValues = Record<string, string>

/** The record's name in the given language, or its base name. */
export function nameOf(record: { name: string; names?: Names }, language: string = i18n.language): string {
  return record.names?.[language as Language]?.trim() || record.name
}

/** A field's label in the current language, else in the first language that has one. */
export function labelOf(labels: Names, language: string = i18n.language): string {
  return (
    labels[language as Language]?.trim() || languages.map((l) => labels[l.code]?.trim()).find((text) => !!text) || ''
  )
}

/** Every name of a record, so a search finds it in any language. */
export const allNames = (record: { name: string; names?: Names }) =>
  [record.name, ...Object.values(record.names ?? {})].join(' ')

/** Trimmed, without empty entries. Never `undefined`, which a backup could not hold. */
export function compact<T extends Record<string, string | undefined>>(values: T | undefined): Record<string, string> {
  return Object.fromEntries(
    Object.entries(values ?? {}).flatMap(([key, value]) => (value?.trim() ? [[key, value.trim()]] : [])),
  )
}
