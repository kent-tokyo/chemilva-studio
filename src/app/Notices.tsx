// What the whole app has to say: a stale tab, a waiting update, and where the data lives.
import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useLocation } from 'react-router'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { databases } from '@/lib/db/db'
import { acknowledgeBackupNotice } from '@/lib/db/repo'
import { onWritten, useSaveState, useStale } from '@/lib/db/saveState'
import { applyUpdate, usePwa } from '@/lib/pwa/register'
import { useStudio } from './context'

/** Whether something was typed or picked that no save has followed yet. */
function useTyped() {
  const { pathname } = useLocation()
  const [typed, setTyped] = useState<string | null>(null)
  useEffect(() => {
    const note = () => setTyped(window.location.pathname)
    document.addEventListener('input', note, true)
    const off = onWritten(() => setTyped(null))
    return () => {
      document.removeEventListener('input', note, true)
      off()
    }
  }, [])
  return typed === pathname
}

export function Notices() {
  const { t } = useTranslation()
  const { workspace, projects } = useStudio()
  const stale = useStale()
  const { waiting } = usePwa()
  const saving = useSaveState()
  const typed = useTyped()
  const held = saving !== 'saved' || typed
  const seen = useLiveQuery(async () => ((await databases.real.settings.get('backupNotice'))?.value ?? '') !== '', [])

  return (
    <div className="grid gap-2 empty:hidden print:hidden">
      {stale && (
        <Alert variant="destructive">
          <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
            {t('pwa.stale')}
            <Button variant="outline" size="sm" onClick={() => window.location.reload()}>
              {t('pwa.reload')}
            </Button>
          </AlertDescription>
        </Alert>
      )}
      {waiting && (
        <Alert>
          <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
            {t(held ? 'pwa.updateHeld' : 'pwa.update')}
            <Button variant="outline" size="sm" disabled={held} onClick={applyUpdate}>
              {t('pwa.updateNow')}
            </Button>
          </AlertDescription>
        </Alert>
      )}
      {workspace === 'real' && projects.length > 0 && seen === false && (
        <section aria-label={t('pwa.backupTitle')} className="bg-muted flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 text-sm">
          <p className="min-w-0 flex-1 basis-64">
            {t('pwa.backupNotice')}{' '}
            <Link className="underline" to="/settings">
              {t('pwa.backupHow')}
            </Link>
          </p>
          <Button variant="outline" size="sm" onClick={() => void acknowledgeBackupNotice()}>
            {t('pwa.understood')}
          </Button>
        </section>
      )}
    </div>
  )
}
