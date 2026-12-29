import { useLiveQuery } from 'dexie-react-hooks'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { useStudio } from '@/app/context'
import { NeedProject } from '@/components/shared/NeedProject'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { databases, type Report } from '@/lib/db/db'

export function useReports() {
  const { workspace, active } = useStudio()
  return useLiveQuery(
    async (): Promise<Report[]> => databases[workspace].reports.where('projectId').equals(active?.id ?? '').toArray(),
    [workspace, active?.id],
  )
}

export function ContentsPage() {
  const { t } = useTranslation()
  const { active } = useStudio()
  const reports = useReports()
  if (!active) return <NeedProject />
  if (!reports) return <p>{t('common.loading')}</p>
  const surveys = reports.filter((r) => r.kind === 'survey').sort((a, b) => a.dueOn.localeCompare(b.dueOn))
  return (
    <div className="grid min-w-0 gap-4 text-sm">
      <h1 className="text-xl font-semibold">{t('nav.contents')}</h1>
      <Alert>
        <AlertDescription>{t('reports.surveyScope')}</AlertDescription>
      </Alert>
      <Button asChild className="justify-self-start">
        <Link to="/reports/contents/new">{t('reports.newSurvey')}</Link>
      </Button>
      <ul className="grid gap-2" aria-label={t('nav.contents')}>
        {surveys.length === 0 && <li className="text-muted-foreground">{t('reports.noSurveys')}</li>}
        {surveys.map((s) => (
          <li key={s.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border p-3">
            <Link className="font-medium break-all underline" to={`/reports/contents/${s.id}`}>
              {s.title}
            </Link>
            <span>{s.customer}</span>
            {s.dueOn && (
              <span>
                {t('reports.dueOn')}: {s.dueOn}
              </span>
            )}
          </li>
        ))}
      </ul>
    </div>
  )
}
