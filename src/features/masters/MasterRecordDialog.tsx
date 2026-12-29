import { zodResolver } from '@hookform/resolvers/zod'
import { useEffect, useMemo, useState } from 'react'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { z } from 'zod'
import { useStudio } from '@/app/context'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Field, FieldError, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import type { CustomMaster, CustomRecord } from '@/lib/db/db'
import { DuplicateCode } from '@/lib/db/formulations'
import { saveMasterRecord } from '@/lib/db/masters'
import { activeFields, normalizeValue, type ValueError } from '@/lib/masters/model'

/** Hidden fields pass through untouched. */
const schemaOf = (master: CustomMaster) =>
  z.object({
    code: z.string().trim().min(1).max(100),
    name: z.string().trim().min(1).max(300),
    values: z.record(z.string(), z.string()).transform((values, context) => {
      const next = { ...values }
      for (const field of activeFields(master)) {
        const result = normalizeValue(field.type, values[field.id] ?? '')
        if ('error' in result) context.addIssue({ code: 'custom', path: [field.id], message: result.error })
        else next[field.id] = result.value
      }
      return next
    }),
  })

export function MasterRecordDialog({
  master,
  state,
  onClose,
}: {
  master: CustomMaster
  /** `record` alone edits it; with `copy` it is the start of a new one. */
  state: { record?: CustomRecord; copy?: boolean } | null
  onClose: () => void
}) {
  const { t } = useTranslation()
  const { workspace } = useStudio()
  const [failure, setFailure] = useState<'duplicate' | 'failed' | null>(null)
  const resolver = useMemo(() => zodResolver(schemaOf(master)), [master])
  const form = useForm({ resolver, defaultValues: { code: '', name: '', values: {} as Record<string, string> } })
  const errors = form.formState.errors
  const editing = state?.record && !state.copy

  useEffect(() => {
    if (!state) return
    const { record, copy } = state
    // Every field needs a value of its own, or the last record's would stay in the input.
    const blank = Object.fromEntries(activeFields(master).map((f) => [f.id, '']))
    form.reset({
      code: copy ? '' : (record?.code ?? ''),
      name: record?.name ?? '',
      values: { ...blank, ...record?.values },
    })
  }, [state, form, master])

  const close = () => {
    setFailure(null)
    onClose()
  }

  const submit = form.handleSubmit(async (values) => {
    setFailure(null)
    try {
      await saveMasterRecord(workspace, master, { ...values, id: editing ? state.record!.id : undefined })
      close()
    } catch (error) {
      setFailure(error instanceof DuplicateCode ? 'duplicate' : 'failed')
    }
  })

  return (
    <Dialog open={state !== null} onOpenChange={(open) => !open && close()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <form onSubmit={submit} noValidate className="grid min-w-0 gap-4">
          <DialogHeader>
            <DialogTitle className="break-all">
              {t(editing ? 'master.editRecord' : 'master.newRecord', { name: master.name })}
            </DialogTitle>
            <DialogDescription>{t('master.codeHelp')}</DialogDescription>
          </DialogHeader>
          {(['code', 'name'] as const).map((field) => (
            <Field key={field} data-invalid={!!errors[field]}>
              <FieldLabel htmlFor={`master-record-${field}`}>{t(`formulation.${field}`)}</FieldLabel>
              <Input
                id={`master-record-${field}`}
                autoComplete="off"
                aria-invalid={!!errors[field]}
                {...form.register(field)}
              />
              {errors[field] && <FieldError>{t(`formulation.${field}Required`)}</FieldError>}
            </Field>
          ))}
          {activeFields(master).map((field) => {
            const error = errors.values?.[field.id] as { message?: string } | undefined
            return (
              <Field key={field.id} data-invalid={!!error}>
                <FieldLabel htmlFor={field.id}>{field.name}</FieldLabel>
                <Input
                  id={field.id}
                  autoComplete="off"
                  type={field.type === 'date' ? 'date' : 'text'}
                  inputMode={field.type === 'number' ? 'decimal' : undefined}
                  aria-invalid={!!error}
                  {...form.register(`values.${field.id}`)}
                />
                {error && <FieldError>{t(`master.error_${error.message as ValueError}`)}</FieldError>}
              </Field>
            )
          })}
          {failure && (
            <Alert variant="destructive">
              <AlertDescription>{t(`formulation.${failure}`)}</AlertDescription>
            </Alert>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={close}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" disabled={form.formState.isSubmitting}>
              {t('project.save')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
