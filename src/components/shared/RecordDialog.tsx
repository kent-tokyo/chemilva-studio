import { zodResolver } from '@hookform/resolvers/zod'
import { useEffect, useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { z } from 'zod'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Field, FieldError, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { DuplicateCode, type Links } from '@/lib/db/formulations'

const schema = z.object({
  code: z.string().trim().min(1).max(100),
  name: z.string().trim().min(1).max(300),
  supplierId: z.string(),
  links: z.record(z.string(), z.string()),
})

export interface RecordValues {
  code: string
  name: string
  supplierId: string | null
  /** Record chosen in each custom master. */
  links?: Links
}

/** A custom master offered in the form, with the records that can be chosen. */
export interface MasterChoice {
  id: string
  name: string
  records: { id: string; label: string }[]
}

export interface RecordForm {
  title: string
  initial: RecordValues
  save: (values: RecordValues) => Promise<void>
}

/** Code and name, with a supplier where one applies. */
export function RecordDialog({
  form: state,
  suppliers,
  masters = [],
  onClose,
}: {
  form: RecordForm | null
  suppliers?: { id: string; name: string }[]
  masters?: MasterChoice[]
  onClose: () => void
}) {
  const { t } = useTranslation()
  const [failure, setFailure] = useState<'duplicate' | 'failed' | null>(null)
  const form = useForm({ resolver: zodResolver(schema), defaultValues: { code: '', name: '', supplierId: 'none', links: {} as Record<string, string> } })
  const errors = form.formState.errors
  const supplierId = useWatch({ control: form.control, name: 'supplierId' })
  const links = useWatch({ control: form.control, name: 'links' })

  useEffect(() => {
    if (!state) return
    const { code, name, supplierId, links = {} } = state.initial
    form.reset({
      code,
      name,
      supplierId: supplierId ?? 'none',
      links: Object.fromEntries(Object.entries(links).map(([master, record]) => [master, record ?? 'none'])),
    })
  }, [state, form])

  const close = () => {
    setFailure(null)
    onClose()
  }

  const submit = form.handleSubmit(async (values) => {
    if (!state) return
    setFailure(null)
    try {
      await state.save({
        code: values.code,
        name: values.name,
        supplierId: values.supplierId === 'none' ? null : values.supplierId,
        // Only what the form showed: choices of archived masters stay as they are.
        links: Object.fromEntries(
          masters.map(({ id }) => [id, (values.links[id] ?? 'none') === 'none' ? null : values.links[id]!]),
        ),
      })
      close()
    } catch (error) {
      setFailure(error instanceof DuplicateCode ? 'duplicate' : 'failed')
    }
  })

  return (
    <Dialog open={state !== null} onOpenChange={(open) => !open && close()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <form onSubmit={submit} noValidate className="grid gap-4">
          <DialogHeader>
            <DialogTitle>{state?.title}</DialogTitle>
            <DialogDescription>{t('formulation.codeHelp')}</DialogDescription>
          </DialogHeader>
          {(['code', 'name'] as const).map((field) => (
            <Field key={field} data-invalid={!!errors[field]}>
              <FieldLabel htmlFor={`record-${field}`}>{t(`formulation.${field}`)}</FieldLabel>
              <Input id={`record-${field}`} autoComplete="off" aria-invalid={!!errors[field]} {...form.register(field)} />
              {errors[field] && <FieldError>{t(`formulation.${field}Required`)}</FieldError>}
            </Field>
          ))}
          {suppliers && (
            <Field>
              <FieldLabel htmlFor="record-supplier">{t('formulation.supplier')}</FieldLabel>
              <Select
                value={supplierId}
                onValueChange={(value) => form.setValue('supplierId', value)}
              >
                <SelectTrigger id="record-supplier">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">{t('formulation.noSupplier')}</SelectItem>
                  {suppliers.map((supplier) => (
                    <SelectItem key={supplier.id} value={supplier.id}>
                      {supplier.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          )}
          {masters.map((master) => (
            <Field key={master.id}>
              <FieldLabel htmlFor={`record-${master.id}`}>{master.name}</FieldLabel>
              <Select
                value={links[master.id] ?? 'none'}
                onValueChange={(value) => form.setValue('links', { ...form.getValues('links'), [master.id]: value })}
              >
                <SelectTrigger id={`record-${master.id}`} className="min-w-0">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">{t('master.none')}</SelectItem>
                  {master.records.map((record) => (
                    <SelectItem key={record.id} value={record.id}>
                      {record.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          ))}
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
