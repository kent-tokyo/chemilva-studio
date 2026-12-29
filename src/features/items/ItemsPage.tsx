import { Plus } from 'lucide-react'
import { useCallback, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { useStudio } from '@/app/context'
import { DataTable, type Column } from '@/components/shared/DataTable'
import { NeedProject } from '@/components/shared/NeedProject'
import { RecordDialog, type RecordForm } from '@/components/shared/RecordDialog'
import { RowMenu } from '@/components/shared/RowMenu'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Field, FieldLabel } from '@/components/ui/field'
import { linksOf, masterChoices } from '@/features/masters/choices'
import { useMasters } from '@/features/masters/useMasters'
import type { Item, ItemKind } from '@/lib/db/db'
import { createItem, duplicateItem, setArchived } from '@/lib/db/formulations'
import { useFormulations } from './useFormulations'

const rowId = (i: Item) => i.id
const rowName = (i: Item) => `${i.code} ${i.name}`

export function ItemsPage({ kind }: { kind: ItemKind }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { workspace, active } = useStudio()
  const data = useFormulations()
  const masters = useMasters()
  const [form, setForm] = useState<RecordForm | null>(null)
  const [archived, setShowArchived] = useState(false)
  const rows = useMemo(
    // Copying an item before the masters are known would lose what was chosen in them.
    () => (masters ? [...(data?.items.values() ?? [])] : []).filter((i) => i.kind === kind && (archived || !i.archived)),
    [data, masters, kind, archived],
  )
  const suppliers = useMemo(() => [...(data?.suppliers.values() ?? [])].filter((s) => !s.archived), [data])
  const openItem = useCallback((item: Item) => void navigate(`/${item.kind}s/${item.id}`), [navigate])
  const newTitle = t(`formulation.new_${kind}`)

  const add = () => {
    if (!active) return
    setForm({
      title: newTitle,
      initial: { code: '', name: '', supplierId: null },
      save: async ({ links, ...values }) =>
        openItem(await createItem(workspace, { ...values, projectId: active.id, kind }, undefined, links)),
    })
  }

  const columns = useMemo<Column<Item>[]>(() => {
    const version = (item: Item) => {
      const newest = data?.of(item.id).at(-1)
      return newest ? `v${newest.number} ${t(`formulation.${newest.status}`)}` : ''
    }
    return [
      {
        id: 'code',
        label: t('formulation.code'),
        fixed: true,
        value: (i) => i.code,
        cell: (i) => (
          <Button variant="link" className="h-auto shrink p-0 text-left break-all whitespace-normal" onClick={() => openItem(i)}>
            {i.code}
          </Button>
        ),
      },
      { id: 'name', label: t('formulation.name'), fixed: true, value: (i) => i.name, className: 'whitespace-normal' },
      {
        id: 'supplier',
        label: t('formulation.supplier'),
        value: (i) => (i.supplierId ? (data?.suppliers.get(i.supplierId)?.name ?? '') : ''),
        className: 'max-lg:hidden',
        hidden: kind === 'product',
      },
      ...(masters?.of(kind) ?? []).map<Column<Item>>((master) => ({
        id: master.id,
        label: master.name,
        value: (i) => masters?.chosen(i.id, master.id)?.name ?? '',
        className: 'whitespace-normal max-lg:hidden',
      })),
      { id: 'version', label: t('formulation.version'), value: version, className: 'max-sm:hidden' },
      {
        id: 'status',
        label: t('formulation.status'),
        value: (i) => t(i.archived ? 'formulation.archived' : 'formulation.inUse'),
        className: 'max-lg:hidden',
      },
    ]
  }, [t, data, masters, kind, openItem])

  const rowActions = useCallback(
    (item: Item) => (
      <RowMenu
        name={item.code}
        actions={[
          [t('formulation.open'), () => openItem(item)],
          [
            t('formulation.duplicateAction'),
            () =>
              setForm({
                title: t('formulation.duplicateTitle', { name: item.code }),
                initial: { code: '', name: item.name, supplierId: item.supplierId, links: linksOf(masters, kind, item.id) },
                save: async (values) =>
                  openItem(
                    await duplicateItem(workspace, item, data?.of(item.id).at(-1), values.code, values.name, values.links),
                  ),
              }),
          ],
          [
            t(item.archived ? 'formulation.unarchive' : 'formulation.archive'),
            () => void setArchived(workspace, 'items', item.id, !item.archived).catch(() => undefined),
          ],
        ]}
      />
    ),
    [t, openItem, workspace, data, masters, kind],
  )

  return (
    <div className="grid min-w-0 gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-semibold">{t(`nav.${kind}s`)}</h1>
        {active && (
          <Button onClick={add}>
            <Plus aria-hidden />
            {newTitle}
          </Button>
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
          <DataTable
            key={kind}
            data={rows}
            columns={columns}
            rowId={rowId}
            rowName={rowName}
            rowActions={rowActions}
          />
        </>
      )}
      <RecordDialog
        form={form}
        suppliers={kind === 'material' ? suppliers : undefined}
        masters={masterChoices(masters, kind, form?.initial.links, t)}
        onClose={() => setForm(null)}
      />
    </div>
  )
}
