/** Notation only: width, spaces, dash characters and leading zeros. The engine validates the number. */
export function normalizeCas(text: string): string {
  return text
    .normalize('NFKC')
    .replace(/\s+/g, '')
    .replace(/[\u2010-\u2015\u2212\u30fc]/g, '-')
    .replace(/^0+(?=\d{2,7}-)/, '')
}

export type Query = { cas: string } | { name: string }

/** Text made only of digits and dashes is read as a CAS number, anything else as an exact name. */
export function toQuery(text: string): Query | null {
  const trimmed = text.trim()
  if (!trimmed) return null
  const cas = normalizeCas(trimmed)
  return /^[\d-]+$/.test(cas) ? { cas } : { name: trimmed }
}

export const queryKey = (query: Query) => ('cas' in query ? `cas:${query.cas}` : `name:${query.name}`)
