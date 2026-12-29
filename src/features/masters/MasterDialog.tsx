import { zodResolver } from '@hookform/resolvers/zod'
import { Eye, EyeOff, Plus, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Controller, useFieldArray, useForm, useWatch } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { z } from 'zod'
import { useStudio } from '@/app/context'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Field, FieldError, FieldLabel, FieldLegend, FieldSet } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import type { CustomMaster, ItemKind } from '@/lib/db/db'
import { DuplicateCode } from '@/lib/db/formulations'
import { saveMaster } from '@/lib/db/masters'
import { fieldTypes, MAX_FIELDS, nameKey } from '@/lib/masters/model'
import { builtInLabels } from './labels'

const kinds = ['material', 'product'] as const satisfies readonly ItemKind[]
const reserved = new Set([...builtInLabels.code, ...builtInLabels.name].map(nameKey))

const schema = z
  .object({
    name: z.string().trim().min(1, 'nameRequired').max(100, 'nameTooLong'),
    targets: z.array(z.enum(kinds)),
    fields: z.array(
      z.object({
        id: z.string(),
        name: z.string().trim().min(1, 'fieldRequired').max(100, 'nameTooLong'),
        type: z.enum(fieldTypes),
        hidden: z.boolean(),
      }),
    ),
  })
  .superRefine(({ fields }, context) => {
    // Field names are the column names of the exported file, so they must be told apart.
    const seen = new Set<string>()
    fields.forEach((field, index) => {
      const key = nameKey(field.name)
      const message = reserved.has(key) ? 'fieldReserved' : key && seen.has(key) ? 'fieldDuplicate' : null
      if (message) context.addIssue({ code: 'custom', path: ['fields', index, 'name'], message })
      seen.add(key)
    })
  })

type Message = 'nameRequired' | 'nameTooLong' | 'fieldRequired' | 'fieldReserved' | 'fieldDuplicate'

/** Defines a master: its name, where it is offered, and its fields. */
export function MasterDialog({
  state,
  onClose,
  onCreated,
}: {
  state: { master?: CustomMaster } | null
  onClose: () => void
  onCreated?: (id: string) => void
}) {
  const { t } = useTranslation()
  const { workspace, active } = useStudio()
  const [failure, setFailure] = useState<'duplicateName' | 'failed' | null>(null)
  const form = useForm<z.infer<typeof schema>>({
    resolver: zodResolver(schema),
    defaultValues: { name: '', targets: [...kinds], fields: [] },
  })
  const rows = useFieldArray({ control: form.control, name: 'fields', keyName: 'key' })
  const fields = useWatch({ control: form.control, name: 'fields' })
  const errors = form.formState.errors
  const stored = new Set(state?.master?.fields.map((f) => f.id))

  useEffect(() => {
    if (!state) return
    const { master } = state
    form.reset(
      master
        ? { name: master.name, targets: master.targets, fields: master.fields }
        : { name: '', targets: [...kinds], fields: [] },
    )
  }, [state, form])

  const close = () => {
    setFailure(null)
    onClose()
  }

  const submit = form.handleSubmit(async (values) => {
    if (!active) return
    setFailure(null)
    try {
      const id = await saveMaster(workspace, { ...values, id: state?.master?.id, projectId: active.id })
      close()
      if (!state?.master) onCreated?.(id)
    } catch (error) {
      setFailure(error instanceof DuplicateCode ? 'duplicateName' : 'failed')
    }
  })

  const message = (text: string | undefined) => text && <FieldError>{t(`master.${text as Message}`)}</FieldError>

  return (
    <Dialog open={state !== null} onOpenChange={(open) => !open && close()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <form onSubmit={submit} noValidate className="grid min-w-0 gap-4">
          <DialogHeader>
            <DialogTitle>{t(state?.master ? 'master.editTitle' : 'master.newTitle')}</DialogTitle>
            <DialogDescription>{t('master.defineHelp')}</DialogDescription>
          </DialogHeader>
          <Field data-invalid={!!errors.name}>
            <FieldLabel htmlFor="master-name">{t('master.name')}</FieldLabel>
            <Input
              id="master-name"
              autoComplete="off"
              placeholder={t('master.namePlaceholder')}
              aria-invalid={!!errors.name}
              {...form.register('name')}
            />
            {message(errors.name?.message)}
          </Field>
          <Controller
            control={form.control}
            name="targets"
            render={({ field }) => (
              <FieldSet>
                <FieldLegend variant="label">{t('master.targets')}</FieldLegend>
                {kinds.map((kind) => (
                  <Field key={kind} orientation="horizontal">
                    <Checkbox
                      id={`master-target-${kind}`}
                      checked={field.value.includes(kind)}
                      onCheckedChange={(on) => field.onChange(kinds.filter((k) => (k === kind ? !!on : field.value.includes(k))))}
                    />
                    <FieldLabel htmlFor={`master-target-${kind}`}>{t(`nav.${kind}s`)}</FieldLabel>
                  </Field>
                ))}
              </FieldSet>
            )}
          />
          <FieldSet>
            <FieldLegend variant="label">{t('master.fields')}</FieldLegend>
            <p className="text-muted-foreground text-sm">{t('master.fieldsHelp')}</p>
            <ul className="grid gap-3">
              {rows.fields.map((row, index) => {
                const error = errors.fields?.[index]?.name
                const hidden = fields[index]?.hidden ?? false
                const kept = stored.has(row.id)
                const number = index + 1
                return (
                  <li key={row.key} className="grid gap-1" data-testid="master-field">
                    <div className="flex flex-wrap items-center gap-2">
                      <Input
                        className="min-w-40 flex-1"
                        autoComplete="off"
                        aria-label={t('master.fieldName', { number })}
                        aria-invalid={!!error}
                        {...form.register(`fields.${index}.name`)}
                      />
                      <Controller
                        control={form.control}
                        name={`fields.${index}.type`}
                        render={({ field }) => (
                          // Changing the type of stored values could lose them.
                          <Select value={field.value} onValueChange={field.onChange} disabled={kept}>
                            <SelectTrigger className="w-28" aria-label={t('master.fieldType', { number })}>
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {fieldTypes.map((type) => (
                                <SelectItem key={type} value={type}>
                                  {t(`master.type_${type}`)}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        )}
                      />
                      {kept ? (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label={t(hidden ? 'master.showField' : 'master.hideField', { number })}
                          onClick={() => form.setValue(`fields.${index}.hidden`, !hidden)}
                        >
                          {hidden ? <EyeOff aria-hidden /> : <Eye aria-hidden />}
                        </Button>
                      ) : (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label={t('master.removeField', { number })}
                          onClick={() => rows.remove(index)}
                        >
                          <Trash2 aria-hidden />
                        </Button>
                      )}
                      {hidden && <Badge variant="outline">{t('master.hidden')}</Badge>}
                    </div>
                    {message(error?.message)}
                  </li>
                )
              })}
            </ul>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="justify-self-start self-start"
              disabled={rows.fields.length >= MAX_FIELDS}
              onClick={() => rows.append({ id: `fld_${crypto.randomUUID()}`, name: '', type: 'text', hidden: false })}
            >
              <Plus aria-hidden />
              {t('master.addField')}
            </Button>
          </FieldSet>
          {failure && (
            <Alert variant="destructive">
              <AlertDescription>{t(failure === 'failed' ? 'formulation.failed' : 'master.duplicateName')}</AlertDescription>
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
