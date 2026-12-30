/** `h225, P303 + P361 + P353` to `['H225', 'P303+P361+P353']`. */
export function statementCodes(input: string): string[] {
  const codes = input
    .normalize('NFKC')
    .toUpperCase()
    .replace(/\s*\+\s*/g, '+')
    .split(/[\s,;、]+/)
    .filter(Boolean)
  return [...new Set(codes)]
}

/** Published texts leave blanks (…, [ ], 【 】) that the author has to complete or choose. */
export const hasBlank = (text: string) => /…|\.\.\.|\[[^\]]*\]|【[^】]*】/.test(text)
