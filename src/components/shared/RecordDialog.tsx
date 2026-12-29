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
import { languages } from '@/i18n'
import type { FieldDef } from '@/lib/db/db'
import { DuplicateCode, type Links } from '@/lib/db/formulations'
import { labelOf, nameOf, type CustomValues, type Names } from '@/lib/names'

const schema = z.object({
  code: z.string().trim().min(1).max(100),
  name: z.string().trim().min(1).max(300),
  supplierId: z.string(),
  names: z.record(z.string(), z.string().max(300)),
  custom: z.record(z.string(), z.string().max(2000)),
  links: z.record(z.string(), z.string()),
})

export interface RecordValues {
  code: string
  name: string
  supplierId: string | null
  names?: Names
  custom?: CustomValues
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

/** Code, names and custom fields, with a supplier where one applies. */
export function RecordDialog({
  form: state,
  suppliers,
  fields = [],
  withoutCode = false,
  masters = [],
  onClose,
}: {
  form: RecordForm | null
  suppliers?: { id: string; name: string; names?: Names }[]
  fields?: FieldDef[]
  /** For records identified by something else, such as a CAS number. */
  withoutCode?: boolean
  masters?: MasterChoice[]
  onClose: () => void
}) {
  const { t } = useTranslation()
  const [failure, setFailure] = useState<'duplicate' | 'failed' | null>(null)
  const form = useForm<z.infer<typeof schema>>({
    resolver: zodResolver(schema),
    defaultValues: { code: '', name: '', supplierId: 'none', names: {}, custom: {}, links: {} },
  })
  const errors = form.formState.errors
  const supplierId = useWatch({ control: form.control, name: 'supplierId' })
  const links = useWatch({ control: form.control, name: 'links' })

  useEffect(() => {
    if (!state) return
    const { initial } = state
    form.reset({
      ...initial,
      // The hidden code only has to pass the check.
      code: withoutCode ? '-' : initial.code,
      supplierId: initial.supplierId ?? 'none',
      // Every input needs a value of its own, or a reset would keep the last record's text.
      names: Object.fromEntries(languages.map((l) => [l.code, initial.names?.[l.code] ?? ''])),
      custom: Object.fromEntries(fields.map((f) => [f.id, initial.custom?.[f.id] ?? ''])),
      links: Object.fromEntries(Object.entries(initial.links ?? {}).map(([master, record]) => [master, record ?? 'none'])),
    })
    // `fields` is read when the dialog opens; a later change does not discard what was typed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
        ...values,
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
      <DialogContent className="max-h-[85vh] overflow-y-auto">
        <form onSubmit={submit} noValidate className="grid gap-4">
          <DialogHeader>
            <DialogTitle>{state?.title}</DialogTitle>
            <DialogDescription>{t(withoutCode ? 'fields.namesHelp' : 'formulation.codeHelp')}</DialogDescription>
          </DialogHeader>
          {(withoutCode ? (['name'] as const) : (['code', 'name'] as const)).map((field) => (
            <Field key={field} data-invalid={!!errors[field]}>
              <FieldLabel htmlFor={`record-${field}`}>{t(`formulation.${field}`)}</FieldLabel>
              <Input id={`record-${field}`} autoComplete="off" aria-invalid={!!errors[field]} {...form.register(field)} />
              {errors[field] && <FieldError>{t(`formulation.${field}Required`)}</FieldError>}
            </Field>
          ))}
          <details className="grid gap-2 rounded-lg border p-3">
            <summary className="cursor-pointer text-sm font-medium">{t('fields.otherNames')}</summary>
            <div className="grid gap-3 pt-3">
              {languages.map((l) => (
                <Field key={l.code}>
                  <FieldLabel htmlFor={`record-name-${l.code}`}>{t('fields.nameIn', { language: l.label })}</FieldLabel>
                  <Input id={`record-name-${l.code}`} lang={l.code} autoComplete="off" {...form.register(`names.${l.code}`)} />
                </Field>
              ))}
            </div>
          </details>
          {fields.map((f) => (
            <Field key={f.id}>
              <FieldLabel htmlFor={`record-${f.id}`}>{labelOf(f.labels)}</FieldLabel>
              <Input id={`record-${f.id}`} autoComplete="off" {...form.register(`custom.${f.id}`)} />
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
                      {nameOf(supplier)}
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
