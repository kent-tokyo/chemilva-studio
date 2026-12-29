import { zodResolver } from '@hookform/resolvers/zod'
import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { z } from 'zod'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Field, FieldError, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import type { Project, Workspace } from '@/lib/db/db'
import { createProject, renameProject } from '@/lib/db/repo'

const schema = z.object({ name: z.string().trim().min(1, 'project.required').max(100, 'project.tooLong') })

export type ProjectDialogState = { mode: 'create' } | { mode: 'rename'; project: Project } | null

export function ProjectDialog({
  state,
  workspace,
  onClose,
}: {
  state: ProjectDialogState
  workspace: Workspace
  onClose: () => void
}) {
  const { t } = useTranslation()
  const [failed, setFailed] = useState(false)
  const form = useForm({ resolver: zodResolver(schema), defaultValues: { name: '' } })
  const error = form.formState.errors.name?.message

  useEffect(() => {
    if (!state) return
    form.reset({ name: state.mode === 'rename' ? state.project.name : '' })
  }, [state, form])

  const close = () => {
    setFailed(false)
    onClose()
  }

  const submit = form.handleSubmit(async ({ name }) => {
    if (!state) return
    setFailed(false)
    try {
      if (state.mode === 'create') await createProject(workspace, name)
      else await renameProject(workspace, state.project.id, name)
      close()
    } catch {
      setFailed(true)
    }
  })

  return (
    <Dialog open={state !== null} onOpenChange={(open) => !open && close()}>
      <DialogContent>
        <form onSubmit={submit} noValidate className="grid gap-4">
          <DialogHeader>
            <DialogTitle>{t(state?.mode === 'rename' ? 'project.renameTitle' : 'project.createTitle')}</DialogTitle>
            <DialogDescription>{t('project.description')}</DialogDescription>
          </DialogHeader>
          <Field data-invalid={!!error}>
            <FieldLabel htmlFor="project-name">{t('project.name')}</FieldLabel>
            <Input id="project-name" autoComplete="off" aria-invalid={!!error} {...form.register('name')} />
            {error && <FieldError>{t(error as 'project.required')}</FieldError>}
          </Field>
          {failed && (
            <Alert variant="destructive">
              <AlertDescription>{t('project.failed')}</AlertDescription>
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
