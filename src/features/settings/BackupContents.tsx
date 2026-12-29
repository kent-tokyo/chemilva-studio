// What a backup file will hold, so nothing leaves this browser unnoticed.
import { useLiveQuery } from 'dexie-react-hooks'
import { useTranslation } from 'react-i18next'
import { useStudio } from '@/app/context'
import { databases } from '@/lib/db/db'

export function BackupContents() {
  const { t } = useTranslation()
  const { workspace } = useStudio()
  const counts = useLiveQuery(async () => {
    const db = databases[workspace]
    const [projects, substances, formulations, originals, documents, customers, sds, labels, containers, works, reports, phrases] = await Promise.all([
      db.projects.count(),
      db.substances.count(),
      db.revisions.count(),
      db.attachments.count(),
      db.received.count(),
      db.customerLists.count(),
      db.sdsRevisions.count(),
      db.labels.count(),
      db.containers.count(),
      db.works.count(),
      db.reports.count(),
      db.phrases.count(),
    ])
    return { projects, substances, formulations, originals, documents, customers, sds, labels, containers, works, reports, phrases }
  }, [workspace])
  if (!counts) return null
  return (
    <div className="text-sm">
      <p>{t('pwa.contains')}</p>
      <ul className="list-disc pl-5" aria-label={t('pwa.contains')}>
        {(Object.keys(counts) as (keyof typeof counts)[]).map((key) => (
          <li key={key}>
            {t(`pwa.content.${key}`)}: {counts[key]}
          </li>
        ))}
      </ul>
      <p className="text-muted-foreground">{t('pwa.notEncrypted')}</p>
    </div>
  )
}
