import { nameOf } from '@/lib/names'
import { zodResolver } from '@hookform/resolvers/zod'
import { useLiveQuery } from 'dexie-react-hooks'
import { ChevronsUpDown } from 'lucide-react'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { useLocation } from 'react-router'
import { z } from 'zod'
import { useStudio } from '@/app/context'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList } from '@/components/ui/command'
import { Field, FieldError, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Spinner } from '@/components/ui/spinner'
import { databases } from '@/lib/db/db'
import { queryKey } from '@/lib/engine/cas'
import { LawPicker } from './LawPicker'
import { LawResults } from './LawResults'
import { LawsNotice } from './LawsNotice'
import { useLabel, useLaws } from './useLaws'
import { today, useSearch } from './useSearch'

const schema = z.object({
  substance: z.string().trim().min(1, 'search.required').max(300),
  asOf: z.iso.date('search.dateRequired'),
})

export function RegulationsPage() {
  const { t } = useTranslation()
  const { workspace, active } = useStudio()
  // The substance arrives in the navigation state, never in the URL.
  const initial = (useLocation().state as { substance?: string } | null)?.substance ?? ''
  const form = useForm({ resolver: zodResolver(schema), defaultValues: { substance: initial, asOf: today() } })
  const { status, laws, own, labels, retry } = useLaws()
  const label = useLabel(labels)
  const [excluded, setExcluded] = useState<string[]>([])
  const [submitted, setSubmitted] = useState(false)
  const [picking, setPicking] = useState(false)
  const { state, search } = useSearch()
  const selected = laws.filter((law) => !excluded.includes(law))
  const registered = useLiveQuery(
    () => (active ? databases[workspace].substances.where('projectId').equals(active.id).sortBy('name') : []),
    [workspace, active?.id],
  )
  const errors = form.formState.errors

  const submit = form.handleSubmit(async ({ substance, asOf }) => {
    setSubmitted(true)
    if (selected.length > 0) await search(substance, asOf, selected, own)
  })

  return (
    <div className="grid min-w-0 gap-4">
      <h1 className="text-xl font-semibold">{t('nav.regulations')}</h1>
      <form onSubmit={submit} noValidate className="grid max-w-3xl gap-4">
        <div className="flex flex-wrap items-start gap-3">
          <Field className="min-w-56 flex-1" data-invalid={!!errors.substance}>
            <FieldLabel htmlFor="substance">{t('search.substance')}</FieldLabel>
            <Input id="substance" autoComplete="off" aria-invalid={!!errors.substance} {...form.register('substance')} />
            {errors.substance && <FieldError>{t('search.required')}</FieldError>}
          </Field>
          <Field className="w-44" data-invalid={!!errors.asOf}>
            <FieldLabel htmlFor="as-of">{t('search.asOf')}</FieldLabel>
            <Input id="as-of" type="date" aria-invalid={!!errors.asOf} {...form.register('asOf')} />
            {errors.asOf && <FieldError>{t('search.dateRequired')}</FieldError>}
          </Field>
        </div>
        {!!registered?.length && (
          <Popover open={picking} onOpenChange={setPicking}>
            <PopoverTrigger asChild>
              <Button type="button" variant="outline" role="combobox" aria-expanded={picking} className="justify-self-start">
                {t('substance.choose')}
                <ChevronsUpDown aria-hidden />
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-80 p-0" align="start">
              <Command>
                <CommandInput placeholder={t('table.filter')} />
                <CommandList>
                  <CommandEmpty>{t('table.noMatch')}</CommandEmpty>
                  {registered.map((substance) => (
                    <CommandItem
                      key={substance.id}
                      value={`${nameOf(substance)} ${substance.cas}`}
                      onSelect={() => {
                        form.setValue('substance', substance.cas)
                        setPicking(false)
                      }}
                    >
                      {nameOf(substance)} ({substance.cas})
                    </CommandItem>
                  ))}
                </CommandList>
              </Command>
            </PopoverContent>
          </Popover>
        )}
        <LawsNotice status={status} retry={retry} />
        {status === 'ready' && (
          <LawPicker
            laws={laws}
            selected={selected}
            label={label}
            onChange={(next) => setExcluded(laws.filter((l) => !next.includes(l)))}
            invalid={submitted && selected.length === 0}
          />
        )}
        {!!own?.laws.length && (
          <p className="text-muted-foreground text-sm">{t('search.ownLists', { laws: own.laws.map(label).join(', ') })}</p>
        )}
        <Button type="submit" className="justify-self-start" disabled={status !== 'ready' || state.status === 'loading'}>
          {state.status === 'loading' && <Spinner />}
          {t(state.status === 'loading' ? 'search.running' : 'search.check')}
        </Button>
      </form>
      <div aria-live="polite" className="grid min-w-0 gap-3">
        {state.status === 'error' && (
          <Alert variant="destructive">
            <AlertDescription>{t(`search.${state.error}`)}</AlertDescription>
          </Alert>
        )}
        {state.status === 'done' && (
          <>
            <p className="text-muted-foreground text-sm">
              {t('search.queried', { query: queryKey(state.query).replace(/^\w+:/, '') })} · {t('engine.basisDate')}{' '}
              {state.asOf}
            </p>
            <LawResults results={state.results} labels={state.labels} input={state.input} asOf={state.asOf} />
          </>
        )}
      </div>
    </div>
  )
}
