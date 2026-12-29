import { Download } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { useStudio } from '@/app/context'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Field, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { databases } from '@/lib/db/db'
import { setWorkspace } from '@/lib/db/repo'
import { tracked } from '@/lib/db/saveState'
import {
  BackupError,
  exportBackup,
  MAX_BACKUP_BYTES,
  parseBackup,
  restoreBackup,
  type Backup,
  type BackupErrorCode,
} from '@/lib/io/backup'
import { version } from '../../../package.json'

export function BackupSection() {
  const { t, i18n } = useTranslation()
  const { workspace } = useStudio()
  const [pending, setPending] = useState<Backup | null>(null)
  const [error, setError] = useState<BackupErrorCode | 'export' | null>(null)
  const [busy, setBusy] = useState(false)

  const download = async () => {
    setError(null)
    try {
      const backup = await exportBackup(databases[workspace], version)
      const url = URL.createObjectURL(new Blob([JSON.stringify(backup)], { type: 'application/json' }))
      const link = document.createElement('a')
      link.href = url
      link.download = `chemilva-studio-${workspace === 'demo' ? 'sample-' : ''}${backup.createdAt.slice(0, 10)}.json`
      link.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
      toast.success(t('settings.exported'))
    } catch {
      setError('export')
    }
  }

  const inspect = async (file: File) => {
    setError(null)
    try {
      if (file.size > MAX_BACKUP_BYTES) throw new BackupError('tooLarge')
      setPending(await parseBackup(await file.text()))
    } catch (e) {
      setError(e instanceof BackupError ? e.code : 'unknown')
    }
  }

  const restore = async () => {
    if (!pending) return
    setBusy(true)
    try {
      // A backup is always restored into your own data, never into the sample.
      const count = await tracked(() => restoreBackup(databases.real, pending))
      await setWorkspace('real')
      toast.success(t('settings.restored', { count }))
    } catch (e) {
      setError(e instanceof BackupError ? e.code : 'unknown')
    } finally {
      setPending(null)
      setBusy(false)
    }
  }

  return (
    <section id="backup" className="grid gap-3" aria-labelledby="backup-title">
      <h2 id="backup-title" className="text-base font-semibold">
        {t('settings.backup')}
      </h2>
      <p className="text-muted-foreground text-sm">{t('settings.backupHelp')}</p>
      <Button variant="outline" className="justify-self-start" onClick={() => void download()}>
        <Download aria-hidden />
        {t('settings.export')}
      </Button>
      <Field>
        <FieldLabel htmlFor="backup-file">{t('settings.file')}</FieldLabel>
        <Input
          id="backup-file"
          type="file"
          accept="application/json,.json"
          onChange={(event) => {
            const file = event.target.files?.[0]
            event.target.value = ''
            if (file) void inspect(file)
          }}
        />
      </Field>
      {error && (
        <Alert variant="destructive">
          <AlertDescription>{t(error === 'export' ? 'settings.exportFailed' : `errors.${error}`)}</AlertDescription>
        </Alert>
      )}
      <Dialog open={pending !== null} onOpenChange={(open) => !open && !busy && setPending(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('settings.restoreTitle')}</DialogTitle>
            <DialogDescription>
              {pending &&
                t('settings.restoreSummary', {
                  projects: pending.records.projects.length,
                  attachments: pending.records.attachments.length,
                  date: new Date(pending.createdAt).toLocaleString(i18n.language),
                })}{' '}
              {t('settings.restoreNote')}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" disabled={busy} onClick={() => setPending(null)}>
              {t('common.cancel')}
            </Button>
            <Button disabled={busy} onClick={() => void restore()}>
              {t('settings.restore')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  )
}
