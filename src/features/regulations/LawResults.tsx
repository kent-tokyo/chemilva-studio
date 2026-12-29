import { CircleAlert, CircleHelp, CircleMinus, FileSearch } from 'lucide-react'
import { useCallback, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { DataTable, type Column } from '@/components/shared/DataTable'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { categoryOf, type Category } from '@/lib/engine/category'
import { engineVersion } from '@/lib/engine/client'
import type { LabelMap, LawResult } from '@/lib/engine/schema'
import { useLabel } from './useLaws'

export function CategoryBadge({ category }: { category: Category }) {
  const { t } = useTranslation()
  const Icon = category === 'listed' ? CircleAlert : category === 'notListed' ? CircleMinus : CircleHelp
  return (
    <Badge variant={category === 'listed' ? 'default' : 'outline'}>
      <Icon aria-hidden />
      {t(`result.${category}`)}
    </Badge>
  )
}

const rowId = (r: LawResult) => r.law

export function LawResults({
  results,
  labels,
  input,
  asOf,
}: {
  results: LawResult[]
  labels: LabelMap
  input: string
  asOf: string
}) {
  const { t } = useTranslation()
  const label = useLabel(labels)
  const [open, setOpen] = useState<LawResult | null>(null)
  const rowName = useCallback((r: LawResult) => label(r.law), [label])

  const columns = useMemo<Column<LawResult>[]>(
    () => [
      {
        id: 'law',
        label: t('result.law'),
        fixed: true,
        value: (r) => label(r.law),
        cell: (r) => (
          <Button variant="link" className="h-auto shrink p-0 text-left whitespace-normal" onClick={() => setOpen(r)}>
            {label(r.law)}
          </Button>
        ),
        className: 'whitespace-normal',
      },
      {
        id: 'outcome',
        label: t('result.outcome'),
        fixed: true,
        value: (r) => t(`result.${categoryOf(r)}`),
        cell: (r) => <CategoryBadge category={categoryOf(r)} />,
      },
      {
        id: 'entry',
        label: t('result.entry'),
        value: (r) => r.matches.map((m) => m.legalName).join(', '),
        className: 'whitespace-normal max-sm:hidden',
      },
      {
        id: 'reasons',
        label: t('result.reasons'),
        value: (r) => r.reasons.map(label).join(' / '),
        className: 'whitespace-normal max-lg:hidden',
      },
    ],
    [t, label],
  )

  const rowActions = useCallback(
    (r: LawResult) => (
      <Button variant="ghost" size="icon" aria-label={t('result.evidenceFor', { law: label(r.law) })} onClick={() => setOpen(r)}>
        <FileSearch aria-hidden />
      </Button>
    ),
    [t, label],
  )

  return (
    <>
      <DataTable data={results} columns={columns} rowId={rowId} rowName={rowName} rowActions={rowActions} />
      <Sheet open={open !== null} onOpenChange={(value) => !value && setOpen(null)}>
        <SheetContent className="overflow-y-auto data-[side=right]:w-full data-[side=right]:sm:max-w-xl">
          {open && (
            <>
              <SheetHeader>
                <SheetTitle>{t('result.evidence')}</SheetTitle>
                <SheetDescription>{label(open.law)}</SheetDescription>
              </SheetHeader>
              <div className="grid gap-4 px-4 pb-6 text-sm break-words">
                <CategoryBadge category={categoryOf(open)} />
                <Facts
                  rows={[
                    [t('result.input'), input],
                    [t('engine.basisDate'), asOf],
                    [t('result.engineStatus'), label(open.status)],
                    [t('result.reasons'), open.reasons.map(label).join(' / ')],
                    [t('engine.version'), engineVersion],
                    [t('engine.dataset'), open.dataVersions.join(', ') || '—'],
                  ]}
                />
                {open.matches.length === 0 && <p>{t('result.none')}</p>}
                {open.matches.map((match, index) => (
                  <div key={index} className="grid gap-1 border-t pt-3">
                    <h3 className="font-medium">{match.legalName}</h3>
                    <Facts
                      rows={[
                        [t('result.cas'), match.cas.join(', ')],
                        [t('result.designation'), label(match.designation)],
                        ...match.details,
                      ]}
                    />
                  </div>
                ))}
                <div className="grid gap-1 border-t pt-3">
                  <h3 className="font-medium">{t('engine.sources')}</h3>
                  {open.sources.map((source) => (
                    <p key={source.url}>
                      {source.publisher}, {source.title} ({t('engine.retrieved', { date: source.retrieved_on })}){' '}
                      <span className="text-muted-foreground break-all">{source.url}</span>
                    </p>
                  ))}
                </div>
                <p className="text-muted-foreground">
                  {t('result.unconfirmed')} {t('engine.notice')}
                </p>
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>
    </>
  )
}

function Facts({ rows }: { rows: [string, string][] }) {
  return (
    <dl className="grid gap-x-4 gap-y-1 sm:grid-cols-[11rem_1fr]">
      {rows.map(([term, value], index) => (
        <div key={index} className="contents">
          <dt className="text-muted-foreground break-all">{term}</dt>
          <dd className="break-words">{value}</dd>
        </div>
      ))}
    </dl>
  )
}
