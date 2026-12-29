// How an engine answer is shown, both on the working screen and in a saved report.
import { useTranslation } from 'react-i18next'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import type { Basis, RoadReport, SectionCheck, Segregation, Source, UnRow } from '@/lib/trade/schema'

/** A code of the engine in the user's language, or as it is when there is no word for it. */
export function useCode() {
  const { t, i18n } = useTranslation()
  return (group: string, code: string) => (i18n.exists(`trade.${group}.${code}`) ? t(`trade.${group}.${code}` as 'trade.title') : code)
}

export function Sources({ sources }: { sources: (Source | string)[] }) {
  const { t } = useTranslation()
  return (
    <ul className="text-muted-foreground text-xs break-all" aria-label={t('trade.sources')}>
      {sources.map((s, i) => (
        <li key={i}>
          {typeof s === 'string'
            ? s
            : `${s.publisher ?? ''} ${s.title} (${s.amended_as_of ?? s.retrieved_on ?? ''}) ${s.url ?? ''}`}
        </li>
      ))}
    </ul>
  )
}

export function BasisNote({ basis }: { basis: Basis }) {
  const { t } = useTranslation()
  return (
    <div className="grid gap-1">
      <p className="text-muted-foreground">
        {t('trade.basis', { table: basis.table_id, edition: basis.hs_edition, verified: basis.verified_on, asOf: basis.as_of })}
      </p>
      {basis.newer_than_verification && <p>{t('trade.newer')}</p>}
      <Sources sources={basis.sources} />
    </div>
  )
}

export function UnRows({ rows }: { rows: UnRow[] }) {
  const { t } = useTranslation()
  if (rows.length === 0) return <p>{t('trade.unNotFound')}</p>
  return (
    <div className="min-w-0 rounded-lg border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{t('trade.un')}</TableHead>
            <TableHead>{t('trade.shippingName')}</TableHead>
            <TableHead>{t('trade.hazardClass')}</TableHead>
            <TableHead>{t('trade.packingGroup')}</TableHead>
            <TableHead className="max-sm:hidden">{t('trade.labelCodes')}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((r, i) => (
            <TableRow key={`${r.number}-${r.packing_group}-${i}`}>
              <TableCell>{r.number}</TableCell>
              <TableCell className="whitespace-normal">{r.name}</TableCell>
              <TableCell>{r.forbidden ? t('trade.forbidden') : r.class}</TableCell>
              <TableCell>{r.packing_group}</TableCell>
              <TableCell className="max-sm:hidden">{r.labels.join(', ')}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  )
}

export function SegregationView({ report }: { report: Segregation }) {
  const { t } = useTranslation()
  const code = useCode()
  return (
    <div className="grid gap-2">
      {report.result.pairs.length === 0 && <p>{t('trade.noPairs')}</p>}
      <ul className="grid gap-1">
        {report.result.pairs.map((p) => (
          <li key={`${p.first}-${p.second}`}>
            {p.first} × {p.second}: <Badge variant={p.rule === 'no_restriction' ? 'outline' : 'destructive'}>{code('rule', p.rule)}</Badge>
          </li>
        ))}
      </ul>
      {report.result.assumptions.length > 0 && (
        <p>
          {t('trade.assumptions')}: {report.result.assumptions.join(' / ')}
        </p>
      )}
      <p className="text-muted-foreground">{report.limitation}</p>
      <Sources sources={report.sources} />
    </div>
  )
}

export function SectionCheckView({ check }: { check: SectionCheck }) {
  const code = useCode()
  return (
    <div className="grid gap-2" data-testid="section-check">
      <p>
        <Badge variant={check.status === 'needs_review' ? 'destructive' : 'outline'}>{code('check', check.status)}</Badge>
      </p>
      <ul className="grid gap-1">
        {check.findings.map((f) => (
          <li key={f.code}>
            {code('finding', f.code)} <span className="text-muted-foreground">({f.message})</span>
          </li>
        ))}
      </ul>
      {check.rows.length > 0 && <UnRows rows={check.rows} />}
      <p className="text-muted-foreground">{check.limitation}</p>
      <Sources sources={[check.source]} />
    </div>
  )
}

export function RoadView({ report }: { report: RoadReport }) {
  const { t } = useTranslation()
  const code = useCode()
  return (
    <div className="grid gap-2" data-testid="road-result">
      {!report.complete && (
        <Alert>
          <AlertDescription>{t('trade.incomplete')}</AlertDescription>
        </Alert>
      )}
      <p>
        {t('trade.totalMultiple', { value: report.total_multiple })} ·{' '}
        {t('trade.measures')}: <strong>{code('applies', report.designated_quantity_measures)}</strong>
      </p>
      <ul className="grid gap-2">
        {report.items.map((item) => (
          <li key={item.id} className="rounded-lg border p-2">
            <div className="font-medium">
              {item.id}: {item.category ? code('category', item.category) : t('trade.uncategorised')}
            </div>
            {item.class && (
              <div>
                {t('trade.fireClass', { number: item.class })} · {t('trade.grade')} {item.grade ?? '—'} ·{' '}
                {t('trade.designated')} {item.designated_quantity} · {t('trade.multiple')} {item.multiple ?? '—'}
              </div>
            )}
            {item.cautions.length > 0 && <div>{t('trade.cautions')}: {item.cautions.join('、')}</div>}
            {item.coverings.length > 0 && <div>{t('trade.coverings')}: {item.coverings.join('、')}</div>}
            {item.missing.length > 0 && (
              <div className="text-destructive">
                {t('trade.missing')}: {item.missing.map((m) => code('fact', m)).join(', ')}
              </div>
            )}
          </li>
        ))}
      </ul>
      {report.mixed_loading.map((p) => (
        <p key={`${p.first}-${p.second}`}>
          {p.first} × {p.second}: {code('sharing', p.sharing)}
        </p>
      ))}
      <ul className="text-muted-foreground list-disc pl-5">
        {report.limitations.map((l) => (
          <li key={l}>{l}</li>
        ))}
      </ul>
      <Sources sources={report.sources} />
    </div>
  )
}
