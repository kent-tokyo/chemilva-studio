import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { handledAmounts } from '@/lib/engine/client'
import type { HandledReport } from '@/lib/engine/schema'
import { toCsv } from '@/lib/io/csv'
import { download } from '@/lib/io/download'
import type { HandledInput } from '@/lib/reports/handled'
import { Grid } from './shared'

type Answer = { ok: true; value: HandledReport } | { ok: false; message: string }

/** The engine's split of the issued quantities into listed substances. Nothing here is edited. */
export function Handled(props: {
  input: HandledInput
  site: string
  nameOf: (cas: string) => string
  versionOf: (revisionId: string) => string
}) {
  const { t } = useTranslation()
  const key = JSON.stringify(props.input)
  const [answer, setAnswer] = useState<{ key: string; answer: Answer } | null>(null)
  useEffect(() => {
    let current = true
    handledAmounts(JSON.parse(key) as HandledInput)
      .catch((e: unknown): Answer => ({ ok: false, message: String(e) }))
      .then((next) => current && setAnswer({ key, answer: next }))
    return () => {
      current = false
    }
  }, [key])

  if (answer?.key !== key) return <p>{t('common.loading')}</p>
  if (!answer.answer.ok) {
    return (
      <Alert variant="destructive">
        <AlertDescription className="break-all">
          {t('reports.handledFailed')} {answer.answer.message}
        </AlertDescription>
      </Alert>
    )
  }
  const report = answer.answer.value
  const code = (value: string) => t(`reports.handledCode.${value}`, { defaultValue: value })
  const amount = (row: HandledReport['substances'][number]) => {
    const range = row.handled_kg
    if (!range) return t('reports.notCalculated')
    if (range.max === null) return t('reports.atLeast', { value: range.min })
    return range.min === range.max ? `${range.min} kg` : `${range.min}–${range.max} kg`
  }
  const head = [t('reports.column.cas'), t('reports.column.name'), t('reports.designation'), t('reports.handledIssued'), t('reports.threshold'), t('reports.column.status')]
  const rows = report.substances.map((r) => [
    r.cas,
    props.nameOf(r.cas),
    `${r.designation.ordinance_number} ${r.designation.legal_name} (${code(r.designation.category)})`,
    amount(r),
    `${r.threshold_percent}%`,
    [code(r.status), ...r.reasons.map(code)].join(' / '),
  ])
  const notes = [
    ...report.reasons.map(code),
    ...(report.unknown_items.length ? [t('reports.unknownIssued', { names: report.unknown_items.map(props.versionOf).join(', ') })] : []),
    ...(report.not_in_source_list.length ? [t('reports.notListed', { list: report.not_in_source_list.join(', ') })] : []),
    ...report.limitations.map(code),
  ]
  const csv = () =>
    download(
      toCsv([[t('inventory.site'), props.site], [t('reports.year'), report.fiscal_year], head, ...rows, ...notes.map((n) => [n])]),
      'text/csv',
      `prtr-${report.fiscal_year}-handled.csv`,
    )

  return (
    <div className="grid min-w-0 gap-2">
      {rows.length === 0 ? <p className="text-muted-foreground">{t('reports.noListed')}</p> : <Grid label={t('reports.handledHeading')} head={head} rows={rows} />}
      <ul className="text-muted-foreground list-disc pl-5">
        {notes.map((n) => (
          <li key={n}>{n}</li>
        ))}
      </ul>
      <Button variant="outline" className="justify-self-start" disabled={rows.length === 0} onClick={csv}>
        {t('reports.handledCsv')}
      </Button>
    </div>
  )
}
