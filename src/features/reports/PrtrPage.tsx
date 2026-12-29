import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router'
import { useStudio } from '@/app/context'
import { NeedProject } from '@/components/shared/NeedProject'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { today, useStock } from '@/features/inventory/useStock'
import { Choice, Text } from '@/features/sds/fields'
import { saveReport } from '@/lib/db/reports'
import { fiscalYearOf } from '@/lib/reports/model'
import { useReports } from './ContentsPage'

export function PrtrPage() {
  const { t } = useTranslation()
  const { workspace, active } = useStudio()
  const reports = useReports()
  const stock = useStock()
  const navigate = useNavigate()
  const [site, setSite] = useState('')
  // The year most likely to be reported is the one that has ended.
  const [year, setYear] = useState(() => String(fiscalYearOf(today()) - 1))
  const [problem, setProblem] = useState('')
  if (!active) return <NeedProject />
  if (!reports || !stock) return <p>{t('common.loading')}</p>
  const records = reports.filter((r) => r.kind === 'prtr').sort((a, b) => b.year - a.year || a.site.localeCompare(b.site))
  const sites = [...new Set(stock.locations.map((l) => l.site))].sort()

  const create = async () => {
    setProblem('')
    if (!site || !/^(19|20)\d\d$/.test(year)) return setProblem(t('reports.prtrNeeds'))
    const old = records.find((r) => r.site === site && r.year === Number(year))
    if (old) return void navigate(`/reports/prtr/${old.id}`)
    try {
      const id = await saveReport(workspace, null, { projectId: active.id, kind: 'prtr', title: `${site} ${year}`, site, year: Number(year), rows: [] })
      void navigate(`/reports/prtr/${id}`)
    } catch {
      setProblem(t('formulation.failed'))
    }
  }

  return (
    <div className="grid min-w-0 gap-4 text-sm">
      <h1 className="text-xl font-semibold">{t('nav.prtr')}</h1>
      <Alert>
        <AlertDescription>{t('reports.prtrScope')}</AlertDescription>
      </Alert>
      {sites.length === 0 ? (
        <p>{t('reports.needSite')}</p>
      ) : (
        <form
          className="grid gap-3 rounded-lg border p-3 sm:grid-cols-3"
          aria-label={t('reports.newPrtr')}
          onSubmit={(e) => {
            e.preventDefault()
            void create()
          }}
        >
          <Choice id="prtr-site" label={t('inventory.site')} value={site} onChange={setSite} options={sites.map((s) => [s, s])} />
          <Text id="prtr-year" label={t('reports.year')} help={t('reports.yearHelp')} value={year} onChange={setYear} />
          <div className="grid content-start justify-items-start gap-1">
            <Button type="submit">{t('reports.open')}</Button>
            {problem && (
              <p role="alert" className="text-destructive">
                {problem}
              </p>
            )}
          </div>
        </form>
      )}
      <ul className="grid gap-2" aria-label={t('nav.prtr')}>
        {records.length === 0 && <li className="text-muted-foreground">{t('reports.noPrtr')}</li>}
        {records.map((r) => (
          <li key={r.id} className="rounded-lg border p-3">
            <Link className="font-medium break-all underline" to={`/reports/prtr/${r.id}`}>
              {r.site}, {t('reports.fy', { year: r.year })}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  )
}
