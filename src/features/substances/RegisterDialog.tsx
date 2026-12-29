import { zodResolver } from '@hookform/resolvers/zod'
import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { z } from 'zod'
import { useStudio } from '@/app/context'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Field, FieldError, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { DuplicateSubstance, registerSubstance } from '@/lib/db/repo'
import type { Candidate } from './candidates'

const schema = z.object({ name: z.string().trim().min(1).max(300) })

export function RegisterDialog({
  candidate,
  inputText,
  onClose,
}: {
  candidate: Candidate | null
  inputText: string
  onClose: () => void
}) {
  const { t } = useTranslation()
  const { workspace, active } = useStudio()
  const [failure, setFailure] = useState<'duplicate' | 'failed' | null>(null)
  const form = useForm({ resolver: zodResolver(schema), defaultValues: { name: '' } })
  const error = !!form.formState.errors.name

  useEffect(() => {
    if (candidate) form.reset({ name: candidate.name })
  }, [candidate, form])

  const close = () => {
    setFailure(null)
    onClose()
  }

  const submit = form.handleSubmit(async ({ name }) => {
    if (!candidate || !active) return
    setFailure(null)
    try {
      await registerSubstance(workspace, { projectId: active.id, cas: candidate.cas, name, inputText })
      toast.success(t('substance.done'))
      close()
    } catch (e) {
      setFailure(e instanceof DuplicateSubstance ? 'duplicate' : 'failed')
    }
  })

  return (
    <Dialog open={candidate !== null} onOpenChange={(open) => !open && close()}>
      <DialogContent>
        <form onSubmit={submit} noValidate className="grid gap-4">
          <DialogHeader>
            <DialogTitle>{t('substance.registerTitle')}</DialogTitle>
            <DialogDescription>
              {t('substance.cas')}: {candidate?.cas} · {active?.name}
            </DialogDescription>
          </DialogHeader>
          <Field data-invalid={error}>
            <FieldLabel htmlFor="substance-name">{t('substance.name')}</FieldLabel>
            <Input id="substance-name" autoComplete="off" aria-invalid={error} {...form.register('name')} />
            {error && <FieldError>{t('substance.nameRequired')}</FieldError>}
          </Field>
          {failure && (
            <Alert variant="destructive">
              <AlertDescription>{t(`substance.${failure}`)}</AlertDescription>
            </Alert>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={close}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" disabled={form.formState.isSubmitting}>
              {t('substance.register')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
