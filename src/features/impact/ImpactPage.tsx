import { useLiveQuery } from 'dexie-react-hooks'
import { Download } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useParams, useSearchParams } from 'react-router'
import { useStudio } from '@/app/context'
import { DataTable, type Column } from '@/components/shared/DataTable'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useLabel, useLaws } from '@/features/regulations/useLaws'
import { Text } from '@/features/sds/fields'
import { databases, type AssessedProduct, type Assessment } from '@/lib/db/db'
import { confirmAmendment, handleProduct } from '@/lib/db/impact'
import { phaseOf } from '@/lib/impact/model'
import { toCsv } from '@/lib/io/csv'
import { download } from '@/lib/io/download'
import { countsOf, filters, matches, type Filter } from './counts'

type Change = Assessment['changes'][number]

const rowId = (p: AssessedProduct) => p.itemId
const rowName = (p: AssessedProduct) => `${p.code} ${p.name}`

export function ImpactPage() {
  const { t } = useTranslation()
  const { id = '' } = useParams()
  const { workspace } = useStudio()
  const found = useLiveQuery(async () => ({ assessment: await databases[workspace].assessments.get(id) }), [workspace, id])
  if (!found) return <p>{t('common.loading')}</p>
  if (!found.assessment) return <p>{t('impact.notFound')}</p>
  return <Detail assessment={found.assessment} />
}

function Detail({ assessment }: { assessment: Assessment }) {
  const { t } = useTranslation()
  const { workspace } = useStudio()
  const label = useLabel(useLaws().labels)
  const [params, setParams] = useSearchParams()
  const asked = params.get('filter') as Filter
  const filter: Filter = filters.includes(asked) ? asked : 'open'
  const [selected, setSelected] = useState('')
  const counts = countsOf(assessment)
  const product = assessment.products.find((p) => p.itemId === selected)

  const describe = (c: Change) => `${t(`impact.kind.${c.kind}`)} · ${label(c.law)} · ${c.legalName}${c.cas.length ? ` (${c.cas.join(', ')})` : ''}`
  const period = (c: Change) =>
    c.from ? `${c.from} – ${c.until} · ${t(`impact.phase.${phaseOf({ from: c.from, until: c.until || null }, assessment.asOf)}`)}` : ''

  const columns = useMemo<Column<AssessedProduct>[]>(
    () => [
      {
        id: 'name',
        label: t('impact.item'),
        fixed: true,
        value: rowName,
        cell: (p) => (
          <Button variant="link" className="h-auto justify-start p-0 text-left whitespace-normal" onClick={() => setSelected(p.itemId)}>
            {rowName(p)}
          </Button>
        ),
      },
      { id: 'kind', label: t('impact.itemKind'), value: (p) => t(`impact.of.${p.kind}`), className: 'max-sm:hidden' },
      {
        id: 'status',
        label: t('impact.status'),
        value: (p) => t(`impact.filter.${p.status}`),
        cell: (p) => <Badge variant={p.status === 'review' ? 'default' : 'outline'}>{t(`impact.filter.${p.status}`)}</Badge>,
      },
      { id: 'sds', label: t('nav.sds'), value: (p) => p.sds.length, numeric: true, className: 'max-sm:hidden' },
      { id: 'labels', label: t('nav.labels'), value: (p) => p.labels.length, numeric: true, className: 'max-sm:hidden' },
      { id: 'done', label: t('impact.handled'), value: (p) => (p.done ? t('impact.filter.done') : '') },
    ],
    [t],
  )

  const exportCsv = () => {
    const head = ['code', 'name', 'itemKind', 'status', 'change', 'law', 'legalName', 'cas', 'period', 'route', 'sds', 'labels', 'handled', 'memo'] as const
    const rows = assessment.products.flatMap((p) =>
      (p.hits.length ? p.hits : [null]).map((hit) => {
        const change = hit ? assessment.changes[hit.change] : undefined
        return [
          p.code,
          p.name,
          t(`impact.of.${p.kind}`),
          t(`impact.filter.${p.status}`),
          change ? t(`impact.kind.${change.kind}`) : '',
          change ? label(change.law) : '',
          change?.legalName ?? '',
          change?.cas.join(' ') ?? '',
          change ? period(change) : '',
          hit?.route ?? '',
          p.sds.map((s) => `${s.title} v${s.number}`).join(' / '),
          p.labels.map((l) => l.name).join(' / '),
          p.done ? t('impact.filter.done') : '',
          p.note,
        ]
      }),
    )
    const basis = [
      [t('impact.asOf'), assessment.asOf],
      [t('batch.engineVersion'), assessment.engineVersion],
      ...assessment.previousSources.map((s) => [t('impact.previous'), s]),
      ...assessment.currentSources.map((s) => [t('impact.current'), s]),
    ]
    download(toCsv([head.map((h) => t(`impact.column.${h}`)), ...rows, [], ...basis]), 'text/csv', 'impact.csv')
  }

  return (
    <div className="grid min-w-0 gap-4 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-semibold">
          {assessment.previousName} → {assessment.currentName}
        </h1>
        <Button variant="outline" onClick={exportCsv}>
          <Download aria-hidden />
          {t('impact.csv')}
        </Button>
      </div>
      <p className="text-muted-foreground">
        {t('impact.asOf')} {assessment.asOf} · {t('batch.engineVersion')} {assessment.engineVersion}
      </p>
      <Amendment assessment={assessment} />
      <details>
        <summary className="cursor-pointer">{t('impact.basis')}</summary>
        {(['previousSources', 'currentSources'] as const).map((side) => (
          <ul key={side} className="list-disc pl-5 break-all">
            {assessment[side].map((s) => (
              <li key={s}>
                {t(side === 'previousSources' ? 'impact.previous' : 'impact.current')}: {s}
              </li>
            ))}
          </ul>
        ))}
      </details>

      <section className="grid gap-2" aria-label={t('impact.changes')}>
        <h2 className="text-base font-semibold">
          {t('impact.changes')} ({assessment.changes.length})
        </h2>
        {assessment.changes.length === 0 && <p>{t('impact.noChanges')}</p>}
        <ul className="grid gap-1">
          {assessment.changes.map((c, i) => (
            <li key={i} className="flex flex-wrap items-center gap-2">
              <span>{describe(c)}</span>
              <span className="text-muted-foreground">{period(c)}</span>
              {c.manual && <Badge variant="destructive">{t('impact.manual')}</Badge>}
            </li>
          ))}
        </ul>
      </section>

      <nav className="flex flex-wrap gap-2" aria-label={t('impact.filterBy')}>
        {filters.map((f) => (
          <Button key={f} size="sm" variant={f === filter ? 'default' : 'outline'} aria-pressed={f === filter} onClick={() => setParams({ filter: f })}>
            {t(`impact.filter.${f}`)}: {counts[f]}
          </Button>
        ))}
      </nav>
      <p className="text-muted-foreground">{t('impact.countsNote')}</p>
      <DataTable data={assessment.products.filter(matches[filter])} columns={columns} rowId={rowId} rowName={rowName} />

      {product && (
        <section className="grid gap-3 rounded-lg border p-3" aria-label={rowName(product)}>
          <h2 className="text-base font-semibold">
            <Link className="underline" to={`/${product.kind}s/${product.itemId}`}>
              {rowName(product)}
            </Link>
          </h2>
          {product.hits.length === 0 ? (
            <p>{t('impact.unjudgedWhy')}</p>
          ) : (
            <ul className="grid gap-1">
              {product.hits.map((hit, i) => (
                <li key={i}>
                  {describe(assessment.changes[hit.change]!)}
                  <br />
                  <span className="text-muted-foreground">
                    {t('impact.route')}: {hit.route}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {product.sds.length > 0 && (
            <p>
              {t('nav.sds')}: {product.sds.map((s) => `${s.title} v${s.number}`).join(' / ')}
            </p>
          )}
          {product.labels.length > 0 && (
            <p className="flex flex-wrap gap-2">
              {t('nav.labels')}:
              {product.labels.map((l) => (
                <Link key={l.id} className="underline" to={`/labels/${l.id}`}>
                  {l.name}
                </Link>
              ))}
            </p>
          )}
          <Handling key={product.itemId} product={product} save={(done, note) => handleProduct(workspace, assessment.id, product.itemId, done, note)} />
        </section>
      )}
    </div>
  )
}

function Handling({ product, save }: { product: AssessedProduct; save: (done: boolean, note: string) => Promise<void> }) {
  const { t, i18n } = useTranslation()
  const [note, setNote] = useState(product.note)
  const date = new Intl.DateTimeFormat(i18n.language, { dateStyle: 'medium', timeStyle: 'short' })
  return (
    <div className="grid max-w-xl gap-2">
      <Text id="memo" multiline label={t('impact.column.memo')} value={note} onChange={setNote} />
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" onClick={() => void save(product.done, note)}>
          {t('impact.saveMemo')}
        </Button>
        <Button onClick={() => void save(!product.done, note)}>{t(product.done ? 'impact.reopen' : 'impact.markDone')}</Button>
      </div>
      {product.history.length > 0 && (
        <ul className="text-muted-foreground" aria-label={t('impact.history')}>
          {product.history.map((h, i) => (
            <li key={i}>
              {date.format(new Date(h.at))} · {t(h.done ? 'impact.filter.done' : 'impact.filter.open')}
              {h.note && ` · ${h.note}`}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/** A difference between lists is only that until a person has checked the publisher. */
function Amendment({ assessment }: { assessment: Assessment }) {
  const { t } = useTranslation()
  const { workspace } = useStudio()
  const [url, setUrl] = useState('')
  const [checkedOn, setCheckedOn] = useState('')
  const ok = /^https:\/\/\S+$/.test(url) && checkedOn !== ''
  if (assessment.amendment)
    return (
      <p className="flex flex-wrap items-center gap-2">
        <Badge>{t('impact.amendment')}</Badge>
        <a className="break-all underline" href={assessment.amendment.url} target="_blank" rel="noreferrer noopener">
          {assessment.amendment.url}
        </a>
        <span>{assessment.amendment.checkedOn}</span>
        <Button variant="ghost" size="sm" onClick={() => void confirmAmendment(workspace, assessment.id, null)}>
          {t('impact.withdraw')}
        </Button>
      </p>
    )
  return (
    <details>
      <summary className="flex cursor-pointer flex-wrap items-center gap-2">
        <Badge variant="outline">{t('impact.listDiff')}</Badge>
        {t('impact.confirmAmendment')}
      </summary>
      <div className="grid max-w-xl gap-2 pt-2">
        <Text id="amendment-url" type="url" label={t('impact.officialUrl')} value={url} onChange={setUrl} />
        <Text id="amendment-date" type="date" label={t('impact.checkedOn')} value={checkedOn} onChange={setCheckedOn} />
        <Button className="justify-self-start" disabled={!ok} onClick={() => void confirmAmendment(workspace, assessment.id, { url, checkedOn })}>
          {t('impact.record')}
        </Button>
      </div>
    </details>
  )
}
