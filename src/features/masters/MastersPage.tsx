import { Plus } from 'lucide-react'
import { useCallback, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router'
import { useStudio } from '@/app/context'
import { DataTable, type Column } from '@/components/shared/DataTable'
import { NeedProject } from '@/components/shared/NeedProject'
import { RowMenu } from '@/components/shared/RowMenu'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Field, FieldLabel } from '@/components/ui/field'
import type { CustomMaster } from '@/lib/db/db'
import { setArchived } from '@/lib/db/formulations'
import { activeFields } from '@/lib/masters/model'
import { MasterDialog } from './MasterDialog'
import { useMasters } from './useMasters'

const rowId = (m: CustomMaster) => m.id
const rowName = (m: CustomMaster) => m.name

export function MastersPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { workspace, active } = useStudio()
  const data = useMasters()
  const [dialog, setDialog] = useState<{ master?: CustomMaster } | null>(null)
  const [archived, setShowArchived] = useState(false)
  const rows = useMemo(() => (data?.all ?? []).filter((m) => archived || !m.archived), [data, archived])

  const columns = useMemo<Column<CustomMaster>[]>(
    () => [
      {
        id: 'name',
        label: t('master.name'),
        fixed: true,
        value: (m) => m.name,
        cell: (m) => (
          <Link className="break-all underline" to={`/masters/${m.id}`}>
            {m.name}
          </Link>
        ),
        className: 'whitespace-normal',
      },
      {
        id: 'targets',
        label: t('master.targets'),
        value: (m) => m.targets.map((kind) => t(`nav.${kind}s`)).join(', '),
        className: 'max-sm:hidden',
      },
      {
        id: 'fields',
        label: t('master.fields'),
        value: (m) => activeFields(m).map((f) => f.name).join(', '),
        className: 'whitespace-normal max-lg:hidden',
      },
      { id: 'records', label: t('master.records'), numeric: true, value: (m) => data?.recordsOf(m.id).length ?? 0 },
      {
        id: 'status',
        label: t('formulation.status'),
        value: (m) => t(m.archived ? 'formulation.archived' : 'formulation.inUse'),
        className: 'max-lg:hidden',
      },
    ],
    [t, data],
  )

  const rowActions = useCallback(
    (m: CustomMaster) => (
      <RowMenu
        name={m.name}
        actions={[
          [t('formulation.open'), () => void navigate(`/masters/${m.id}`)],
          [t('master.editTitle'), () => setDialog({ master: m })],
          [
            t(m.archived ? 'formulation.unarchive' : 'formulation.archive'),
            () => void setArchived(workspace, 'customMasters', m.id, !m.archived).catch(() => undefined),
          ],
        ]}
      />
    ),
    [t, navigate, workspace],
  )

  return (
    <div className="grid min-w-0 gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-semibold">{t('nav.masters')}</h1>
        {active && (
          <Button onClick={() => setDialog({})}>
            <Plus aria-hidden />
            {t('master.newTitle')}
          </Button>
        )}
      </div>
      <p className="text-muted-foreground max-w-3xl text-sm">{t('master.intro')}</p>
      {!active ? (
        <NeedProject />
      ) : !data ? (
        <p>{t('common.loading')}</p>
      ) : data.all.length === 0 ? (
        <p className="text-sm">{t('master.empty')}</p>
      ) : (
        <>
          <Field orientation="horizontal">
            <Checkbox id="show-archived" checked={archived} onCheckedChange={(v) => setShowArchived(!!v)} />
            <FieldLabel htmlFor="show-archived">{t('formulation.showArchived')}</FieldLabel>
          </Field>
          <DataTable data={rows} columns={columns} rowId={rowId} rowName={rowName} rowActions={rowActions} />
        </>
      )}
      <MasterDialog state={dialog} onClose={() => setDialog(null)} onCreated={(id) => void navigate(`/masters/${id}`)} />
    </div>
  )
}
