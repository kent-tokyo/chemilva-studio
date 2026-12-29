import { normalizeCas } from '@/lib/engine/cas'
import { parseDelimited } from '@/lib/io/csv'
import { bases, newLine, units, type Amount, type Basis, type Line } from './model'

export interface PasteLookup {
  /** CAS number to substance ID. */
  substances: Map<string, string>
  /** Material code to the ID of its newest issued revision. */
  materials: Map<string, string>
}

export type PasteError = 'unknownComponent' | 'unknownUnit' | 'unknownBasis'

export interface PastedRow {
  line: Line
  error: PasteError | null
}

const UNDISCLOSED = /^(undisclosed|非開示|未公开|不公开)$/i

function amountOf(text: string): Amount {
  if (UNDISCLOSED.test(text)) return { type: 'undisclosed' }
  const range = text.match(/^(.*?)\s*(?:-|–|~|〜|～)\s*(.*)$/)
  return range ? { type: 'range', min: range[1]!, max: range[2]! } : { type: 'exact', value: text }
}

/** Columns: component (CAS or material code), amount, unit, basis, source. */
export function parsePaste(text: string, basis: Basis, lookup: PasteLookup): PastedRow[] {
  return parseDelimited(text, text.includes('\t') ? '\t' : ',')
    .filter((cells) => cells.some((cell) => cell.trim()))
    .map((cells) => {
      const [component = '', amount = '', unit = '', given = '', source = ''] = cells.map((c) => c.trim())
      const line = newLine(basis)
      let error: PasteError | null = null
      const substance = lookup.substances.get(normalizeCas(component))
      const material = lookup.materials.get(component)
      if (material) line.component = { kind: 'material', revisionId: material }
      else if (substance) line.component = { kind: 'substance', substanceId: substance }
      else if (UNDISCLOSED.test(component)) line.component = { kind: 'undisclosed', name: '' }
      else error = 'unknownComponent'
      line.amount = amountOf(amount.normalize('NFKC').replace(/%$/, '').trim())
      const u = unit === '%' || unit === '' ? 'percent' : unit.toLowerCase()
      if ((units as readonly string[]).includes(u)) line.unit = u as Line['unit']
      else error ??= 'unknownUnit'
      if (given) {
        const b = given.toLowerCase().replace(/[\s%]+/g, '_').replace(/_$/, '')
        const match = bases.find((x) => x === b || x.startsWith(`${b}_`))
        if (match) line.basis = match
        else error ??= 'unknownBasis'
      }
      line.source = source
      return { line, error }
    })
}
