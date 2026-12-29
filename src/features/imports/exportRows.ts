import type { TFunction } from 'i18next'
import { categoryOf } from '@/lib/engine/category'
import { queryKey } from '@/lib/engine/cas'
import type { ScreenOutcome } from '@/lib/engine/schema'
import type { BatchRow } from '@/lib/io/batch'

export type RowState = 'ok' | 'empty' | 'invalid' | 'failed'

export interface ResultRow extends BatchRow {
  state: RowState
  outcome: ScreenOutcome | undefined
}

export function resultRows(rows: BatchRow[], outcomes: Map<string, ScreenOutcome>): ResultRow[] {
  return rows.map((row) => {
    const outcome = row.query ? outcomes.get(queryKey(row.query)) : undefined
    const state = !row.query ? 'empty' : !outcome ? 'failed' : outcome.ok ? 'ok' : outcome.error
    return { ...row, outcome, state }
  })
}

export const queried = (row: BatchRow) => (row.query ? ('cas' in row.query ? row.query.cas : row.query.name) : '')

/** The exported table: every input column, then what was found under each regulation. */
export function exportTable(options: {
  headers: string[]
  rows: ResultRow[]
  laws: string[]
  label: (code: string) => string
  t: TFunction
  asOf: string
  engineVersion: string
}): (string | number)[][] {
  const { headers, rows, laws, label, t, asOf, engineVersion } = options
  const head = [
    t('batch.line'),
    ...headers,
    t('batch.queried'),
    t('batch.outcome'),
    ...laws.flatMap((law) => [
      label(law),
      `${label(law)}: ${t('batch.engineStatus')}`,
      `${label(law)}: ${t('batch.reasons')}`,
      `${label(law)}: ${t('batch.listedNames')}`,
    ]),
    t('engine.basisDate'),
    t('batch.engineVersion'),
    t('batch.dataVersions'),
  ]
  return [
    head,
    ...rows.map((row) => {
      const results = row.outcome?.ok ? row.outcome.results : []
      return [
        row.line,
        ...row.cells,
        queried(row),
        t(`batch.${row.state}`),
        ...laws.flatMap((law) => {
          const result = results.find((r) => r.law === law)
          return result
            ? [
                t(`result.${categoryOf(result)}`),
                label(result.status),
                result.reasons.map(label).join(' / '),
                result.matches.map((m) => m.legalName).join(' / '),
              ]
            : ['', '', '', '']
        }),
        asOf,
        engineVersion,
        [...new Set(results.flatMap((r) => r.dataVersions))].join(' '),
      ]
    }),
  ]
}
