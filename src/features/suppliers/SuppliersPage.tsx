import { Plus } from 'lucide-react'
import { useCallback, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useStudio } from '@/app/context'
import { DataTable, type Column } from '@/components/shared/DataTable'
import { FieldsDialog } from '@/components/shared/FieldsDialog'
import { fieldColumns, useFields } from '@/components/shared/useFields'
import { allNames, nameOf } from '@/lib/names'
import { NeedProject } from '@/components/shared/NeedProject'
import { RecordDialog, type RecordForm } from '@/components/shared/RecordDialog'
import { RowMenu } from '@/components/shared/RowMenu'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Field, FieldLabel } from '@/components/ui/field'
import { useFormulations } from '@/features/items/useFormulations'
import { saveSupplier, setArchived, type Supplier } from '@/lib/db/formulations'

const rowId = (s: Supplier) => s.id
const rowName = (s: Supplier) => nameOf(s)

export function SuppliersPage() {
  const { t } = useTranslation()
  const { workspace, active } = useStudio()
  const data = useFormulations()
  const fields = useFields('supplier')
  const [form, setForm] = useState<RecordForm | null>(null)
  const [archived, setShowArchived] = useState(false)
  const rows = useMemo(
    () => [...(data?.suppliers.values() ?? [])].filter((s) => archived || !s.archived),
    [data, archived],
  )

  const open = useCallback(
    (title: string, supplier?: Supplier, copy = false) => {
      if (!active) return
      setForm({
        title,
        initial: { code: copy ? '' : (supplier?.code ?? ''), name: supplier?.name ?? '', supplierId: null, names: supplier?.names, custom: supplier?.custom },
        save: (values) =>
          saveSupplier(workspace, {
            id: copy ? undefined : supplier?.id,
            projectId: active.id,
            code: values.code,
            name: values.name,
            names: values.names,
            custom: values.custom,
          }),
      })
    },
    [active, workspace],
  )

  const columns = useMemo<Column<Supplier>[]>(
    () => [
      { id: 'code', label: t('formulation.code'), fixed: true, value: (s) => s.code },
      { id: 'name', label: t('formulation.name'), fixed: true, value: (s) => nameOf(s), search: allNames, className: 'whitespace-normal' },
      ...fieldColumns<Supplier>(fields),
      {
        id: 'status',
        label: t('formulation.status'),
        value: (s) => t(s.archived ? 'formulation.archived' : 'formulation.inUse'),
        className: 'max-sm:hidden',
      },
    ],
    [t, fields],
  )

  const rowActions = useCallback(
    (s: Supplier) => (
      <RowMenu
        name={nameOf(s)}
        actions={[
          [t('formulation.edit'), () => open(t('formulation.editSupplier'), s)],
          [t('formulation.duplicateAction'), () => open(t('formulation.newSupplier'), s, true)],
          [
            t(s.archived ? 'formulation.unarchive' : 'formulation.archive'),
            () => void setArchived(workspace, 'suppliers', s.id, !s.archived).catch(() => undefined),
          ],
        ]}
      />
    ),
    [t, open, workspace],
  )

  return (
    <div className="grid min-w-0 gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-semibold">{t('nav.suppliers')}</h1>
        {active && (
          <div className="flex flex-wrap gap-2">
            <FieldsDialog target="supplier" />
            <Button onClick={() => open(t('formulation.newSupplier'))}>
              <Plus aria-hidden />
              {t('formulation.newSupplier')}
            </Button>
          </div>
        )}
      </div>
      {!active ? (
        <NeedProject />
      ) : (
        <>
          <Field orientation="horizontal">
            <Checkbox id="show-archived" checked={archived} onCheckedChange={(v) => setShowArchived(!!v)} />
            <FieldLabel htmlFor="show-archived">{t('formulation.showArchived')}</FieldLabel>
          </Field>
          <DataTable data={rows} columns={columns} rowId={rowId} rowName={rowName} rowActions={rowActions} />
        </>
      )}
      <RecordDialog form={form} fields={fields} onClose={() => setForm(null)} />
    </div>
  )
}
