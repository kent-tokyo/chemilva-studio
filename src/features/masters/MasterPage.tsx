import { ArrowLeft, Download, FileUp, Pencil, Plus } from 'lucide-react'
import { useCallback, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useParams } from 'react-router'
import { toast } from 'sonner'
import { useStudio } from '@/app/context'
import { DataTable, type Column } from '@/components/shared/DataTable'
import { RowMenu } from '@/components/shared/RowMenu'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Field, FieldLabel } from '@/components/ui/field'
import type { CustomMaster, CustomRecord } from '@/lib/db/db'
import { setArchived } from '@/lib/db/formulations'
import { toCsv } from '@/lib/io/csv'
import { download } from '@/lib/io/download'
import { toXlsx } from '@/lib/io/spreadsheet'
import { activeFields, exportRecords } from '@/lib/masters/model'
import { ImportDialog } from './ImportDialog'
import { MasterDialog } from './MasterDialog'
import { MasterRecordDialog } from './MasterRecordDialog'
import { useMasters, type Masters } from './useMasters'

export function MasterPage() {
  const { t } = useTranslation()
  const { id = '' } = useParams()
  const data = useMasters()
  if (!data) return <p>{t('common.loading')}</p>
  const master = data.all.find((m) => m.id === id)
  if (!master) {
    return (
      <div className="grid justify-items-start gap-2 text-sm">
        <p>{t('formulation.notFound')}</p>
        <Link className="underline" to="/masters">
          {t('nav.masters')}
        </Link>
      </div>
    )
  }
  return <Records key={master.id} master={master} data={data} />
}

const rowId = (r: CustomRecord) => r.id
const rowName = (r: CustomRecord) => `${r.code} ${r.name}`

function Records({ master, data }: { master: CustomMaster; data: Masters }) {
  const { t } = useTranslation()
  const { workspace } = useStudio()
  const [record, setRecord] = useState<{ record?: CustomRecord; copy?: boolean } | null>(null)
  const [definition, setDefinition] = useState<{ master: CustomMaster } | null>(null)
  const [importing, setImporting] = useState(false)
  const [archived, setShowArchived] = useState(false)
  const records = data.recordsOf(master.id)
  const rows = useMemo(
    () => data.recordsOf(master.id).filter((r) => archived || !r.archived),
    [data, master.id, archived],
  )

  const columns = useMemo<Column<CustomRecord>[]>(
    () => [
      { id: 'code', label: t('formulation.code'), fixed: true, value: (r) => r.code, className: 'whitespace-normal' },
      { id: 'name', label: t('formulation.name'), fixed: true, value: (r) => r.name, className: 'whitespace-normal' },
      ...activeFields(master).map<Column<CustomRecord>>((field) => ({
        id: field.id,
        label: field.name,
        numeric: field.type === 'number',
        value: (r) => {
          const value = r.values[field.id] ?? ''
          return field.type === 'number' && value !== '' ? Number(value) : value
        },
        // Shown as entered: a long decimal would lose digits as a number.
        cell: (r) => r.values[field.id] ?? '',
        className: 'whitespace-normal max-sm:hidden',
      })),
      { id: 'uses', label: t('master.uses'), numeric: true, value: (r) => data.uses.get(r.id) ?? 0, className: 'max-sm:hidden' },
      {
        id: 'status',
        label: t('formulation.status'),
        value: (r) => t(r.archived ? 'formulation.archived' : 'formulation.inUse'),
        className: 'max-lg:hidden',
      },
    ],
    [t, master, data],
  )

  const rowActions = useCallback(
    (r: CustomRecord) => (
      <RowMenu
        name={r.code}
        actions={[
          [t('formulation.edit'), () => setRecord({ record: r })],
          [t('formulation.duplicateAction'), () => setRecord({ record: r, copy: true })],
          [
            t(r.archived ? 'formulation.unarchive' : 'formulation.archive'),
            () => void setArchived(workspace, 'customRecords', r.id, !r.archived).catch(() => undefined),
          ],
        ]}
      />
    ),
    [t, workspace],
  )

  const save = async (format: 'csv' | 'xlsx') => {
    try {
      const table = exportRecords(master, rows, { code: t('formulation.code'), name: t('formulation.name') })
      // Characters a file name cannot hold.
      const name = master.name.replace(/[\\/:*?"<>|]/g, '_')
      if (format === 'csv') download(toCsv(table), 'text/csv', `${name}.csv`)
      else {
        const type = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        download(await toXlsx(table), type, `${name}.xlsx`)
      }
    } catch {
      toast.error(t('batch.exportFailed'))
    }
  }

  return (
    <div className="grid min-w-0 gap-4">
      <Link className="text-muted-foreground flex items-center gap-1 text-sm" to="/masters">
        <ArrowLeft className="size-4" aria-hidden />
        {t('nav.masters')}
      </Link>
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-semibold break-all">{master.name}</h1>
        {master.archived && <Badge variant="outline">{t('formulation.archived')}</Badge>}
        <Button variant="ghost" size="sm" onClick={() => setDefinition({ master })}>
          <Pencil aria-hidden />
          {t('master.editTitle')}
        </Button>
        <Button className="sm:ml-auto" onClick={() => setRecord({})}>
          <Plus aria-hidden />
          {t('master.addRecord')}
        </Button>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Field orientation="horizontal" className="w-auto">
          <Checkbox id="show-archived" checked={archived} onCheckedChange={(v) => setShowArchived(!!v)} />
          <FieldLabel htmlFor="show-archived">{t('formulation.showArchived')}</FieldLabel>
        </Field>
        <div className="flex flex-wrap gap-2 sm:ml-auto">
          <Button variant="outline" size="sm" onClick={() => setImporting(true)}>
            <FileUp aria-hidden />
            {t('master.importOpen')}
          </Button>
          <Button variant="outline" size="sm" onClick={() => void save('csv')}>
            <Download aria-hidden />
            {t('batch.csv')}
          </Button>
          <Button variant="outline" size="sm" onClick={() => void save('xlsx')}>
            <Download aria-hidden />
            {t('batch.xlsx')}
          </Button>
        </div>
      </div>
      {records.length === 0 ? (
        <p className="text-sm">{t('master.noRecords')}</p>
      ) : (
        <DataTable data={rows} columns={columns} rowId={rowId} rowName={rowName} rowActions={rowActions} />
      )}
      <MasterRecordDialog master={master} state={record} onClose={() => setRecord(null)} />
      <MasterDialog state={definition} onClose={() => setDefinition(null)} />
      <ImportDialog master={master} records={records} open={importing} onClose={() => setImporting(false)} />
    </div>
  )
}
