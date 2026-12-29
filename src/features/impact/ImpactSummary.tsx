import { useLiveQuery } from 'dexie-react-hooks'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { useStudio } from '@/app/context'
import { databases } from '@/lib/db/db'
import { countsOf } from './counts'

/** The latest comparison of the active project, on Home. */
export function ImpactSummary() {
  const { t } = useTranslation()
  const { workspace, active } = useStudio()
  const latest = useLiveQuery(
    async () => (await databases[workspace].assessments.where('projectId').equals(active?.id ?? '').sortBy('createdAt')).at(-1),
    [workspace, active?.id],
  )
  if (!latest) return null
  const counts = countsOf(latest)
  return (
    <section className="grid gap-1 rounded-lg border p-3 text-sm" aria-label={t('impact.summary')}>
      <h2 className="text-base font-semibold">{t('impact.summary')}</h2>
      <p>
        {latest.previousName} → {latest.currentName}
      </p>
      <ul className="flex flex-wrap gap-4">
        {(['review', 'unjudged', 'done'] as const).map((filter) => (
          <li key={filter}>
            <Link className="underline" to={`/impact/${latest.id}?filter=${filter}`}>
              {t(`impact.filter.${filter}`)}: {counts[filter]}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
