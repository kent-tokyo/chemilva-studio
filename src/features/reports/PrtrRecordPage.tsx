import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useParams } from 'react-router'
import { useStudio } from '@/app/context'
import { NeedProject } from '@/components/shared/NeedProject'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useStock, type Stock } from '@/features/inventory/useStock'
import { useFormulations, type Formulations } from '@/features/items/useFormulations'
import { CategoryBadge } from '@/features/regulations/LawResults'
import { useLabel } from '@/features/regulations/useLaws'
import { Choice, Text } from '@/features/sds/fields'
import type { PrtrRecord } from '@/lib/db/db'
import { saveReport } from '@/lib/db/reports'
import { categoryOf } from '@/lib/engine/category'
import { screen } from '@/lib/engine/client'
import type { LabelMap, LawResult } from '@/lib/engine/schema'
import { toCsv } from '@/lib/io/csv'
import { download } from '@/lib/io/download'
import {
  amountOk,
  contentOf,
  doubleCounts,
  emptyRow,
  methods,
  movedOn,
  releases,
  rowStatus,
  siteActivity,
  type PrtrField,
  type PrtrRow,
} from '@/lib/reports/model'
import { toHandledInput } from '@/lib/reports/handled'
import { useReports } from './ContentsPage'
import { Handled } from './Handled'
import { casIn, Grid, versionName } from './shared'
import { useTotals } from './useTotals'

export function PrtrRecordPage() {
  const { t } = useTranslation()
  const { id } = useParams()
  const { active } = useStudio()
  const data = useFormulations()
  const stock = useStock()
  const reports = useReports()
  if (!active) return <NeedProject />
  if (!data || !stock || !reports) return <p>{t('common.loading')}</p>
  const record = reports.find((r): r is PrtrRecord => r.id === id && r.kind === 'prtr')
  if (!record) return <p>{t('reports.notFound')}</p>
  return <Record key={record.id} record={record} data={data} stock={stock} />
}

/** Which substances the engine finds on the PRTR list at the end of the year. */
function useListing(cas: string[], year: number) {
  const key = JSON.stringify([cas, year])
  const [answer, setAnswer] = useState<{ key: string; labels: LabelMap; found: Map<string, LawResult> } | null>(null)
  useEffect(() => {
    let current = true
    const [numbers, fiscalYear] = JSON.parse(key) as [string[], number]
    if (numbers.length === 0) return
    screen(numbers.map((c) => ({ key: c, query: { cas: c } })), ['jp_prtr'], `${fiscalYear + 1}-03-31`).then(
      ({ outcomes, labels }) => {
        if (current) setAnswer({ key, labels, found: new Map(outcomes.flatMap((o) => (o.ok && o.results[0] ? [[o.key, o.results[0]] as const] : []))) })
      },
      () => current && setAnswer({ key, labels: {}, found: new Map() }),
    )
    return () => {
      current = false
    }
  }, [key])
  return answer?.key === key ? answer : undefined
}

function Record({ record, data, stock }: { record: PrtrRecord; data: Formulations; stock: Stock }) {
  const { t } = useTranslation()
  const siteOf = (location: string | null) => stock.locations.find((l) => l.id === location)?.site ?? null
  const { issued, transfers } = siteActivity(stock.moves, stock.containers, siteOf, record.site, record.year)
  const revisionIds = [...new Set(issued.map((i) => i.revisionId))]
  const totals = useTotals(revisionIds, data)
  const [added, setAdded] = useState<string[]>([])
  const [extra, setExtra] = useState('')

  const found = revisionIds.flatMap((id) => {
    const outcome = totals?.get(id)
    return outcome?.ok ? outcome.expansion.substances.map((s) => s.cas) : []
  })
  const cas = [...new Set([...found, ...record.rows.map((r) => r.cas), ...added])].sort()
  const answer = useListing(cas, record.year)
  const listing = answer?.found
  const label = useLabel(answer?.labels ?? {})
  const nameOf = new Map([...data.substances.values()].map((s) => [s.cas, s.name]))
  const incomplete = revisionIds.flatMap((id) => {
    const outcome = totals?.get(id)
    return outcome && (!outcome.ok || outcome.expansion.unknown) ? [id] : []
  })
  const doubled = doubleCounts(revisionIds, data.revisions)
  const casOf = new Map([...data.substances.values()].map((s) => [s.id, s.cas]))
  // A version whose totals the engine refuses would refuse the whole year, so it is left out and named.
  const usable = issued.filter((i) => totals?.get(i.revisionId)?.ok)
  const refused = revisionIds.filter((id) => totals && !totals.get(id)?.ok)

  const issueRows = issued.map((row) => ({
    name: versionName(data, row.revisionId),
    quantity: `${row.quantity} ${row.unit}`,
    content: (number: string) => {
      const outcome = totals?.get(row.revisionId)
      return outcome?.ok ? contentOf(outcome.expansion, number).content : ''
    },
    moves: row.moves,
  }))

  const saved = new Map(record.rows.map((r) => [r.cas, r]))
  const summaryCsv = () => {
    const head = [t('reports.column.cas'), t('reports.column.name'), t('reports.listed'), ...(['handled', 'handledHow', ...releases, 'method', 'factor', 'factorSource', 'correction'] as const).map((f) => t(`reports.field.${f}`)), t('reports.column.status')]
    const rows = record.rows.map((r) => [
      r.cas,
      nameOf.get(r.cas) ?? '',
      listing?.get(r.cas) ? t(`result.${categoryOf(listing.get(r.cas)!)}`) : '',
      r.handled,
      r.handledHow,
      ...releases.map((f) => r[f]),
      r.method && t(`reports.method.${r.method}`),
      r.factor,
      r.factorSource,
      r.correction,
      t(`reports.rowStatus.${rowStatus(r)}`),
    ])
    download(toCsv([[t('inventory.site'), record.site], [t('reports.year'), record.year], head, ...rows]), 'text/csv', `prtr-${record.year}-summary.csv`)
  }
  const evidenceCsv = () => {
    const head = [t('inventory.when'), t('inventory.kindLabel'), t('inventory.code'), t('reports.column.product'), t('inventory.quantity'), t('inventory.from'), t('inventory.to'), t('reports.column.cas'), t('reports.contentInProduct')]
    const lines = [...issued.flatMap((i) => i.moves), ...transfers].flatMap(({ move, container }) => {
      const base = [movedOn(move), t(`inventory.kind.${move.kind}`), container.code, versionName(data, container.revisionId), `${move.quantity} ${container.unit}`, stock.locationName(move.from ?? ''), stock.locationName(move.to ?? '')]
      const outcome = move.kind === 'out' ? totals?.get(container.revisionId) : undefined
      return outcome?.ok && outcome.expansion.substances.length > 0
        ? outcome.expansion.substances.map((s) => [...base, s.cas, contentOf(outcome.expansion, s.cas).content])
        : [[...base, '', '']]
    })
    download(toCsv([head, ...lines]), 'text/csv', `prtr-${record.year}-evidence.csv`)
  }

  return (
    <div className="grid min-w-0 gap-6 text-sm">
      <h1 className="text-xl font-semibold break-all">
        {record.site}, {t('reports.fy', { year: record.year })}
      </h1>
      <Alert>
        <AlertDescription>{t('reports.prtrScope')}</AlertDescription>
      </Alert>
      {doubled.map((d) => (
        <Alert key={`${d.outer}:${d.inner}`} variant="destructive">
          <AlertDescription>{t('reports.doubled', { outer: versionName(data, d.outer), inner: versionName(data, d.inner) })}</AlertDescription>
        </Alert>
      ))}
      {incomplete.length > 0 && (
        <Alert variant="destructive">
          <AlertDescription>{t('reports.unknownIssued', { names: incomplete.map((id) => versionName(data, id)).join(', ') })}</AlertDescription>
        </Alert>
      )}
      <section className="grid min-w-0 gap-2">
        <h2 className="text-base font-semibold">{t('reports.issuedHeading')}</h2>
        {issueRows.length === 0 ? (
          <p className="text-muted-foreground">{t('reports.noIssues')}</p>
        ) : (
          <Grid
            label={t('reports.issuedHeading')}
            head={[t('reports.column.product'), t('inventory.quantity'), t('reports.sources')]}
            rows={issueRows.map((row) => [
              row.name,
              row.quantity,
              <span key="s" className="flex flex-wrap gap-x-3">
                {row.moves.map(({ move, container }) => (
                  <Link key={move.id} className="underline" to={`/inventory/${container.id}`}>
                    {movedOn(move)} {container.code} {move.quantity} {container.unit}
                  </Link>
                ))}
              </span>,
            ])}
          />
        )}
        {transfers.length > 0 && (
          <>
            <h3 className="font-medium">{t('reports.transfers')}</h3>
            <ul>
              {transfers.map(({ move, container }) => (
                <li key={move.id}>
                  <Link className="underline" to={`/inventory/${container.id}`}>
                    {movedOn(move)} {container.code} {move.quantity} {container.unit}: {stock.locationName(move.from ?? '')} → {stock.locationName(move.to ?? '')}
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
      <section className="grid min-w-0 gap-2">
        <h2 className="text-base font-semibold">{t('reports.handledHeading')}</h2>
        <p>{t('reports.handledScope')}</p>
        {refused.length > 0 && (
          <Alert variant="destructive">
            <AlertDescription>{t('reports.leftOut', { names: refused.map((id) => versionName(data, id)).join(', ') })}</AlertDescription>
          </Alert>
        )}
        {!totals ? (
          <p>{t('common.loading')}</p>
        ) : usable.length === 0 ? (
          <p className="text-muted-foreground">{t('reports.noIssues')}</p>
        ) : (
          <Handled
            input={toHandledInput(record.year, usable, data.revisions, casOf)}
            site={record.site}
            nameOf={(c) => nameOf.get(c) ?? ''}
            versionOf={(id) => versionName(data, id)}
          />
        )}
      </section>
      <section className="grid min-w-0 gap-3">
        <h2 className="text-base font-semibold">{t('reports.bySubstance')}</h2>
        {!totals && <p>{t('common.loading')}</p>}
        {cas.map((number) => {
          const listed = listing?.get(number)
          const designation = listed?.matches.map((m) => `${label(m.designation)} ${m.legalName}`).join(', ')
          const contents = issueRows.flatMap((row) => (row.content(number) ? [`${row.name}: ${row.quantity} × ${row.content(number)}`] : []))
          return (
            <SubstanceForm
              key={number}
              record={record}
              saved={saved.get(number)}
              cas={number}
              title={`${number} ${nameOf.get(number) ?? ''}`}
              listing={
                listed && (
                  <span className="flex flex-wrap items-center gap-2">
                    {t('reports.listed')} <CategoryBadge category={categoryOf(listed)} /> {designation}
                  </span>
                )
              }
              contents={contents}
            />
          )
        })}
        <div className="flex flex-wrap items-end gap-2">
          <Text id="prtr-add" label={t('reports.addSubstance')} value={extra} onChange={setExtra} />
          <Button
            variant="outline"
            onClick={() => {
              setAdded((old) => [...old, ...casIn(extra)])
              setExtra('')
            }}
          >
            {t('reports.add')}
          </Button>
        </div>
      </section>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" disabled={record.rows.length === 0 || !listing} onClick={summaryCsv}>
          {t('reports.summaryCsv')}
        </Button>
        <Button variant="outline" disabled={!totals || (issued.length === 0 && transfers.length === 0)} onClick={evidenceCsv}>
          {t('reports.evidenceCsv')}
        </Button>
      </div>
    </div>
  )
}

function SubstanceForm(props: { record: PrtrRecord; saved?: PrtrRow; cas: string; title: string; listing: React.ReactNode; contents: string[] }) {
  const { t } = useTranslation()
  const { workspace } = useStudio()
  const [row, setRow] = useState(() => props.saved ?? emptyRow(props.cas))
  const [problem, setProblem] = useState('')
  const [done, setDone] = useState(false)
  const set = (field: PrtrField) => (value: string) => {
    setDone(false)
    setRow((old) => ({ ...old, [field]: value }))
  }
  const input = (field: PrtrField) => <Text key={field} id={`${props.cas}-${field}`} label={t(`reports.field.${field}`)} value={row[field]} onChange={set(field)} />
  const submit = async () => {
    setProblem('')
    const clean = Object.fromEntries(Object.entries(row).map(([k, v]) => [k, v.trim()])) as PrtrRow
    if (![clean.handled, ...releases.map((r) => clean[r])].every(amountOk)) return setProblem(t('reports.badAmount'))
    try {
      const { id, projectId, kind, title, site, year, rows } = props.record
      await saveReport(workspace, id, { projectId, kind, title, site, year, rows: [...rows.filter((r) => r.cas !== clean.cas), clean] })
      setRow(clean)
      setDone(true)
    } catch {
      setProblem(t('formulation.failed'))
    }
  }
  const status = props.saved && rowStatus(props.saved)
  return (
    <form
      className="grid gap-3 rounded-lg border p-3"
      aria-label={props.title}
      onSubmit={(e) => {
        e.preventDefault()
        void submit()
      }}
    >
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="font-medium break-all">{props.title}</h3>
        <Badge variant={status === 'recorded' ? 'outline' : 'destructive'}>{t(status ? `reports.rowStatus.${status}` : 'reports.rowStatus.notSaved')}</Badge>
      </div>
      {props.listing}
      {props.contents.length > 0 && (
        <ul className="text-muted-foreground" aria-label={t('reports.contentInProduct')}>
          {props.contents.map((c) => (
            <li key={c}>{c}</li>
          ))}
        </ul>
      )}
      <div className="grid gap-3 sm:grid-cols-2">{(['handled', 'handledHow'] as const).map(input)}</div>
      <div className="grid gap-3 sm:grid-cols-3">{releases.map(input)}</div>
      <div className="grid gap-3 sm:grid-cols-3">
        <Choice id={`${props.cas}-method`} label={t('reports.field.method')} value={row.method} onChange={set('method')} options={methods.map((m) => [m, t(`reports.method.${m}`)])} />
        {input('factor')}
        {input('factorSource')}
      </div>
      {input('correction')}
      {problem && (
        <p role="alert" className="text-destructive">
          {problem}
        </p>
      )}
      {done && <p role="status">{t('reports.saved')}</p>}
      <Button type="submit" className="justify-self-start">
        {t('project.save')}
      </Button>
    </form>
  )
}
