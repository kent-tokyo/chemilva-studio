import { zodResolver } from '@hookform/resolvers/zod'
import { useLiveQuery } from 'dexie-react-hooks'
import { FolderPlus, Pencil, Plus, Search } from 'lucide-react'
import { useCallback, useMemo, useState } from 'react'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { z } from 'zod'
import { useStudio } from '@/app/context'
import { DataTable, type Column } from '@/components/shared/DataTable'
import { FieldsDialog } from '@/components/shared/FieldsDialog'
import { RecordDialog, type RecordForm } from '@/components/shared/RecordDialog'
import { fieldColumns, useFields } from '@/components/shared/useFields'
import { updateSubstance } from '@/lib/db/repo'
import { allNames, nameOf } from '@/lib/names'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Field, FieldError, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Spinner } from '@/components/ui/spinner'
import { LawResults } from '@/features/regulations/LawResults'
import { LawsNotice } from '@/features/regulations/LawsNotice'
import { useLaws } from '@/features/regulations/useLaws'
import { today, useSearch } from '@/features/regulations/useSearch'
import { databases, type Substance } from '@/lib/db/db'
import { candidatesOf, type Candidate } from './candidates'
import { RegisterDialog } from './RegisterDialog'

const schema = z.object({
  substance: z.string().trim().min(1).max(300),
  asOf: z.iso.date(),
})

const rowId = (s: Substance) => s.id
const rowName = (s: Substance) => nameOf(s)

export function SubstancesPage() {
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const { workspace, active, createProject } = useStudio()
  const form = useForm({ resolver: zodResolver(schema), defaultValues: { substance: '', asOf: today() } })
  const { status, laws, retry } = useLaws()
  const { state, search } = useSearch()
  const fields = useFields('substance')
  const [editing, setEditing] = useState<RecordForm | null>(null)
  const [registering, setRegistering] = useState<Candidate | null>(null)
  const registered = useLiveQuery(
    () => (active ? databases[workspace].substances.where('projectId').equals(active.id).toArray() : []),
    [workspace, active?.id],
  )
  const errors = form.formState.errors
  const candidates = state.status === 'done' ? candidatesOf(state.query, state.results) : []

  const columns = useMemo<Column<Substance>[]>(() => {
    const date = new Intl.DateTimeFormat(i18n.language, { dateStyle: 'medium' })
    return [
      { id: 'name', label: t('substance.name'), fixed: true, value: (s) => nameOf(s), search: allNames, className: 'whitespace-normal' },
      { id: 'cas', label: t('substance.cas'), fixed: true, value: (s) => s.cas },
      {
        id: 'createdAt',
        label: t('substance.registeredAt'),
        value: (s) => s.createdAt,
        cell: (s) => date.format(new Date(s.createdAt)),
        className: 'max-sm:hidden',
      },
      ...fieldColumns<Substance>(fields),
    ]
  }, [t, i18n.language, fields])

  const rowActions = useCallback(
    (s: Substance) => (
      <div className="flex justify-end">
        <Button
          variant="ghost"
          size="icon"
          aria-label={`${t('formulation.edit')}: ${nameOf(s)}`}
          onClick={() =>
            setEditing({
              title: t('formulation.edit'),
              initial: { code: '', name: s.name, supplierId: null, names: s.names, custom: s.custom },
              save: (values) => updateSubstance(workspace, s.id, values),
            })
          }
        >
          <Pencil aria-hidden />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          aria-label={`${t('substance.checkRegulations')}: ${nameOf(s)}`}
          onClick={() => void navigate('/regulations', { state: { substance: s.cas } })}
        >
          <Search aria-hidden />
        </Button>
      </div>
    ),
    [t, navigate, workspace],
  )

  return (
    <div className="grid min-w-0 gap-4">
      <h1 className="text-xl font-semibold">{t('substance.title')}</h1>
      <form
        onSubmit={form.handleSubmit(({ substance, asOf }) => search(substance, asOf, laws))}
        noValidate
        className="flex max-w-3xl flex-wrap items-start gap-3"
      >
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
        <Button type="submit" className="self-end" disabled={status !== 'ready' || state.status === 'loading'}>
          {state.status === 'loading' ? <Spinner /> : <Search aria-hidden />}
          {t('search.run')}
        </Button>
      </form>
      <LawsNotice status={status} retry={retry} />
      <div aria-live="polite" className="grid min-w-0 gap-3">
        {state.status === 'error' && (
          <Alert variant="destructive">
            <AlertDescription>{t(`search.${state.error}`)}</AlertDescription>
          </Alert>
        )}
        {state.status === 'done' && (
          <>
            <h2 className="text-base font-semibold">{t('substance.candidates')}</h2>
            {candidates.length === 0 && <p className="text-sm">{t('substance.noCandidates')}</p>}
            {'name' in state.query && candidates.length > 1 && (
              <Alert>
                <AlertDescription>{t('substance.ambiguous')}</AlertDescription>
              </Alert>
            )}
            <ul className="grid max-w-3xl gap-2">
              {candidates.map((candidate) => (
                <li key={candidate.cas} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-2">
                  <span className="break-all">
                    <span className="tabular-nums">{candidate.cas}</span> {candidate.name}
                  </span>
                  <Button variant="outline" size="sm" disabled={!active} onClick={() => setRegistering(candidate)}>
                    <Plus aria-hidden />
                    {t('substance.register')}
                  </Button>
                </li>
              ))}
            </ul>
            <LawResults results={state.results} labels={state.labels} input={state.input} asOf={state.asOf} />
          </>
        )}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold">{t('substance.registered')}</h2>
        <FieldsDialog target="substance" />
      </div>
      {!active ? (
        <div className="grid justify-items-start gap-2 text-sm">
          <p>{t('substance.needProject')}</p>
          <Button variant="outline" onClick={createProject}>
            <FolderPlus aria-hidden />
            {t('project.create')}
          </Button>
        </div>
      ) : registered?.length === 0 ? (
        <p className="text-muted-foreground text-sm">{t('substance.empty')}</p>
      ) : (
        <DataTable data={registered ?? []} columns={columns} rowId={rowId} rowName={rowName} rowActions={rowActions} />
      )}
      <RecordDialog form={editing} fields={fields} withoutCode onClose={() => setEditing(null)} />
      <RegisterDialog
        candidate={registering}
        inputText={state.status === 'done' ? state.input : ''}
        onClose={() => setRegistering(null)}
      />
    </div>
  )
}
