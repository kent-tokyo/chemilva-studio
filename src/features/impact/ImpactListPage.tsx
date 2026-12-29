import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { useStudio } from '@/app/context'
import { DataTable, type Column } from '@/components/shared/DataTable'
import { NeedProject } from '@/components/shared/NeedProject'
import { Button } from '@/components/ui/button'
import { databases, type Assessment } from '@/lib/db/db'
import { countsOf } from './counts'

const rowId = (a: Assessment) => a.id

export function ImpactListPage() {
  const { t, i18n } = useTranslation()
  const { workspace, active } = useStudio()
  const assessments = useLiveQuery(
    () => databases[workspace].assessments.where('projectId').equals(active?.id ?? '').toArray(),
    [workspace, active?.id],
  )
  const columns = useMemo<Column<Assessment>[]>(() => {
    const date = new Intl.DateTimeFormat(i18n.language, { dateStyle: 'medium', timeStyle: 'short' })
    return [
      {
        id: 'when',
        label: t('impact.runAt'),
        fixed: true,
        value: (a) => a.createdAt,
        cell: (a) => (
          <Link className="underline" to={`/impact/${a.id}`}>
            {date.format(new Date(a.createdAt))}
          </Link>
        ),
      },
      { id: 'compared', label: t('impact.compared'), value: (a) => `${a.previousName} → ${a.currentName}`, className: 'whitespace-normal' },
      { id: 'asOf', label: t('impact.asOf'), value: (a) => a.asOf, className: 'max-sm:hidden' },
      { id: 'changes', label: t('impact.changes'), value: (a) => a.changes.length, numeric: true },
      { id: 'open', label: t('impact.open'), value: (a) => countsOf(a).open, numeric: true },
    ]
  }, [t, i18n.language])

  return (
    <div className="grid min-w-0 gap-4 text-sm">
      <h1 className="text-xl font-semibold">{t('nav.impact')}</h1>
      {!active ? (
        <NeedProject />
      ) : (
        <>
          <Button asChild variant="outline" className="justify-self-start">
            <Link to="/regulations/datasets">{t('impact.newComparison')}</Link>
          </Button>
          <DataTable data={assessments ?? []} columns={columns} rowId={rowId} rowName={(a) => a.createdAt} initialSort={[{ id: 'when', desc: true }]} />
        </>
      )}
    </div>
  )
}
