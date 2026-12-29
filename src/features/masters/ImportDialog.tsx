import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { useStudio } from '@/app/context'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Field, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import type { CustomMaster, CustomRecord } from '@/lib/db/db'
import { importMasterRecords } from '@/lib/db/masters'
import { readFile, TableError, type TableErrorCode } from '@/lib/io/spreadsheet'
import { planImport, type ImportPlan } from '@/lib/masters/model'
import { builtInLabels } from './labels'

const SHOWN_ERRORS = 10

/** Reads a table, shows what it would change, and writes only after confirmation. */
export function ImportDialog({
  master,
  records,
  open,
  onClose,
}: {
  master: CustomMaster
  records: CustomRecord[]
  open: boolean
  onClose: () => void
}) {
  const { t } = useTranslation()
  const { workspace } = useStudio()
  const [plan, setPlan] = useState<ImportPlan | null>(null)
  const [failure, setFailure] = useState<TableErrorCode | 'failed' | null>(null)
  const [busy, setBusy] = useState(false)

  const close = () => {
    setPlan(null)
    setFailure(null)
    onClose()
  }

  const inspect = async (file: File) => {
    setPlan(null)
    setFailure(null)
    try {
      const [sheet] = await readFile(file)
      setPlan(planImport(sheet!, master, records, builtInLabels))
    } catch (error) {
      setFailure(error instanceof TableError ? error.code : 'unreadable')
    }
  }

  const run = async () => {
    if (!plan) return
    setBusy(true)
    try {
      await importMasterRecords(workspace, master, plan.records)
      toast.success(t('master.imported', { added: plan.added, updated: plan.updated }))
      close()
    } catch {
      setFailure('failed')
    } finally {
      setBusy(false)
    }
  }

  const ready = plan && plan.errors.length === 0

  return (
    <Dialog open={open} onOpenChange={(next) => !next && !busy && close()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="break-all">{t('master.importTitle', { name: master.name })}</DialogTitle>
          <DialogDescription>{t('master.importHelp')}</DialogDescription>
        </DialogHeader>
        <Field>
          <FieldLabel htmlFor="master-file">{t('master.importFile')}</FieldLabel>
          <Input
            id="master-file"
            type="file"
            accept=".csv,.tsv,.xlsx"
            disabled={busy}
            onChange={(event) => {
              const file = event.target.files?.[0]
              event.target.value = ''
              if (file) void inspect(file)
            }}
          />
        </Field>
        {ready && <p role="status">{t('master.importSummary', { added: plan.added, updated: plan.updated })}</p>}
        {plan && !ready && (
          <Alert variant="destructive">
            <AlertDescription>
              <p>{t('master.importErrors', { count: plan.errors.length })}</p>
              <ul className="list-disc pl-4">
                {plan.errors.slice(0, SHOWN_ERRORS).map((error, index) => (
                  <li key={index} className="break-words">
                    {t('master.importError', { row: error.row, column: error.column })} {t(`master.error_${error.code}`)}
                  </li>
                ))}
              </ul>
            </AlertDescription>
          </Alert>
        )}
        {failure && (
          <Alert variant="destructive">
            <AlertDescription>{t(failure === 'failed' ? 'master.importFailed' : `tableErrors.${failure}`)}</AlertDescription>
          </Alert>
        )}
        <DialogFooter>
          <Button variant="outline" disabled={busy} onClick={close}>
            {t('common.cancel')}
          </Button>
          <Button disabled={!ready || plan.records.length === 0 || busy} onClick={() => void run()}>
            {t('master.import')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
