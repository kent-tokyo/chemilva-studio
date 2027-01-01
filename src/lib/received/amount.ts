// Reads a concentration as a supplier wrote it. It never guesses: where a line leaves two
// readings open, no amount is taken and a person decides.

export interface Amount {
  /** Percent as plain decimals; both empty where nothing could be taken. */
  min: string
  max: string
  /** The text the amount was read from, as written (NFKC). */
  written: string
  /** An amount is there, but which one applies cannot be decided. */
  unsure: boolean
}

type Bound = 'upper' | 'lower' | null

interface Term {
  value: string
  unit: '%' | 'ppm' | null
  bound: Bound
  start: number
  end: number
  /** A number with no unit or bound counts only where it stands by itself. */
  alone: boolean
}

const PREFIX = String.raw`(<=|>=|=<|=>|<|>|≤|≥|≦|≧|less than|more than|up to|低于|小于|大于|不超过)`
const SUFFIX = String.raw`(未満|以下|以上|超過|超える|超|or less|or more)`
const UNIT = String.raw`((?:(?:wt|vol|mol|mass)\.?\s*|質量|重量)?(?:%|ppm))`
const TERM = new RegExp(
  // Not part of a word, a longer number or a chain length such as C12-14.
  String.raw`(?:${PREFIX}\s*)?(?<![A-Za-z\d.,]|[A-Za-z]\d{1,3}-)(\d{1,7}(?:\.\d+)?)(?!\d|\.\d|,\d|-?(?!ppm|wt|vol|mol|mass|to(?![A-Za-z])|or )[A-Za-z]{2})(?:\s*${UNIT})?(?:\s*${SUFFIX})?`,
  'gi',
)
const UPPER = /^(<=|=<|<|≤|≦|less than|up to|低于|小于|不超过|未満|以下|or less)$/i

const DASH = /^\s*(?:-|–|—|−|~|〜|to|から)\s*$/i
const BESIDE = /^\s*(?:[,、]|かつ|and)?\s*$/i

/** An exact decimal shift, so that ppm becomes percent without floating point. */
export function percent(value: string, unit: Term['unit']): string {
  const [whole, fraction = ''] = value.split('.')
  const digits = unit === 'ppm' ? whole!.padStart(5, '0') : whole!
  const cut = unit === 'ppm' ? digits.length - 4 : digits.length
  const head = digits.slice(0, cut).replace(/^0+(?=\d)/, '')
  const tail = (digits.slice(cut) + fraction).replace(/0+$/, '')
  return tail ? `${head}.${tail}` : head
}

function terms(text: string): Term[] {
  return [...text.matchAll(TERM)].map((m) => {
    const [all, prefix, value, unit, suffix] = m
    const word = prefix ?? suffix
    const start = m.index
    const end = start + all.length
    const before = text.slice(0, start)
    const after = text.slice(end)
    return {
      value: value!,
      unit: unit ? (unit.toLowerCase().endsWith('ppm') ? 'ppm' : '%') : null,
      bound: word ? (UPPER.test(word) ? 'upper' : 'lower') : null,
      start,
      end,
      alone: /(^|[\s:：(（\-–—~〜])$/.test(before) && /^($|[\s,;)）\-–—~〜])/.test(after),
    }
  })
}

interface Reading {
  min: string
  max: string
  start: number
  end: number
  /** Marked with a unit or a bound outranks a bare number; a range outranks one value. */
  rank: number
}

export function readAmount(text: string): Amount {
  const found = terms(text)
  const readings: Reading[] = []
  for (let i = 0; i < found.length; i += 1) {
    const a = found[i]!
    const b = found[i + 1]
    const between = b ? text.slice(a.end, b.start) : ''
    const pair = b && (DASH.test(between) || (BESIDE.test(between) && a.bound && b.bound && a.bound !== b.bound))
    const parts = pair ? [a, b] : [a]
    if (pair) i += 1
    const unit = parts.find((p) => p.unit)?.unit ?? null
    const marked = unit !== null || parts.some((p) => p.bound)
    if (!marked && !parts.every((p) => p.alone)) continue
    let min: string
    let max: string
    if (pair) {
      const [low, high] = a.bound === 'upper' ? [b, a] : [a, b]
      min = percent(low.value, low.unit ?? unit)
      max = percent(high.value, high.unit ?? unit)
    } else {
      const value = percent(a.value, unit)
      // One-sided: the range runs to the end of the scale. Whether the limit itself is
      // included stays visible in the text as written.
      min = a.bound === 'upper' ? '0' : value
      max = a.bound === 'lower' ? '100' : value
    }
    // Over 100 % or running backwards is a number of another kind, not an amount.
    if (Number(max) > 100 || Number(min) > Number(max)) continue
    readings.push({ min, max, start: a.start, end: parts.at(-1)!.end, rank: (marked ? 2 : 0) + (pair ? 1 : 0) })
  }
  const best = Math.max(-1, ...readings.map((r) => r.rank))
  const top = readings.filter((r) => r.rank === best)
  if (top.length === 1) {
    const [r] = top as [Reading]
    return { min: r.min, max: r.max, written: text.slice(r.start, r.end).trim(), unsure: false }
  }
  const written = top.map((r) => text.slice(r.start, r.end).trim()).join(' / ')
  return { min: '', max: '', written, unsure: top.length > 1 }
}
