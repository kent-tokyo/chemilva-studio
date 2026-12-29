import { nameOf } from '@/lib/names'
import { useLiveQuery } from 'dexie-react-hooks'
import { FileUp, Plus } from 'lucide-react'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router'
import { useStudio } from '@/app/context'
import { DataTable, type Column } from '@/components/shared/DataTable'
import { NeedProject } from '@/components/shared/NeedProject'
import { Button } from '@/components/ui/button'
import { databases } from '@/lib/db/db'
import { Updates } from './Updates'

interface Row {
  id: string
  title: string
  product: string
  number: number
  status: 'draft' | 'issued'
  updatedAt: string
}

const rowId = (r: Row) => r.id
const rowName = (r: Row) => r.title

export function SdsListPage() {
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const { workspace, active } = useStudio()
  const rows = useLiveQuery(async () => {
    const db = databases[workspace]
    const id = active?.id ?? ''
    const [records, revisions, items] = await Promise.all([
      db.sds.where('projectId').equals(id).toArray(),
      db.sdsRevisions.where('projectId').equals(id).toArray(),
      db.items.where('projectId').equals(id).toArray(),
    ])
    return records.map((record): Row => {
      const last = revisions.filter((r) => r.sdsId === record.id).sort((a, b) => a.number - b.number).at(-1)
      const item = items.find((i) => i.id === record.itemId)
      return {
        id: record.id,
        title: record.title,
        product: item ? `${item.code} ${nameOf(item)}` : '',
        number: last?.number ?? 0,
        status: last?.status ?? 'draft',
        updatedAt: record.updatedAt,
      }
    })
  }, [workspace, active?.id, i18n.language])

  const columns = useMemo<Column<Row>[]>(
    () => [
      {
        id: 'title',
        label: t('sds.name'),
        fixed: true,
        value: (r) => r.title,
        cell: (r) => (
          <Link className="underline" to={`/sds/${r.id}/edit`}>
            {r.title}
          </Link>
        ),
        className: 'whitespace-normal',
      },
      { id: 'product', label: t('sds.product'), value: (r) => r.product, className: 'whitespace-normal max-sm:hidden' },
      { id: 'number', label: t('sds.revision'), numeric: true, value: (r) => r.number },
      { id: 'status', label: t('formulation.status'), value: (r) => t(`formulation.${r.status}`) },
      {
        id: 'updated',
        label: t('sds.updated'),
        value: (r) => r.updatedAt,
        cell: (r) => new Date(r.updatedAt).toLocaleDateString(i18n.language),
        className: 'max-sm:hidden',
      },
    ],
    [t, i18n.language],
  )

  return (
    <div className="grid min-w-0 gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-semibold">{t('nav.sds')}</h1>
        {active && (
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => void navigate('/sds/new?from=file')}>
              <FileUp aria-hidden />
              {t('sds.importFile')}
            </Button>
            <Button onClick={() => void navigate('/sds/new')}>
              <Plus aria-hidden />
              {t('sds.new')}
            </Button>
          </div>
        )}
      </div>
      <Updates />
      {!active ? <NeedProject /> : <DataTable data={rows ?? []} columns={columns} rowId={rowId} rowName={rowName} />}
    </div>
  )
}
