import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router'
import { useStudio } from '@/app/context'
import { DataTable, type Column } from '@/components/shared/DataTable'
import { NeedProject } from '@/components/shared/NeedProject'
import { Button } from '@/components/ui/button'
import { Choice, Text } from '@/features/sds/fields'
import { databases, type LabelRecord } from '@/lib/db/db'
import { createLabel } from '@/lib/db/labels'
import { papers } from '@/lib/label/model'

const rowId = (l: LabelRecord) => l.id
const rowName = (l: LabelRecord) => l.name

export function LabelsPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { workspace, active } = useStudio()
  const data = useLiveQuery(async () => {
    const db = databases[workspace]
    const id = active?.id ?? ''
    const [labels, records, revisions, templates] = await Promise.all([
      db.labels.where('projectId').equals(id).toArray(),
      db.sds.where('projectId').equals(id).toArray(),
      db.sdsRevisions.where('projectId').equals(id).toArray(),
      db.labelTemplates.where('projectId').equals(id).toArray(),
    ])
    return { labels, records, revisions, templates }
  }, [workspace, active?.id])
  const [source, setSource] = useState('')
  const [paper, setPaper] = useState<string>('100x70')
  const [custom, setCustom] = useState({ w: '100', h: '100' })
  const [failed, setFailed] = useState(false)

  const versions = useMemo(
    () =>
      (data?.revisions ?? [])
        .map((r) => {
          const sds = data!.records.find((s) => s.id === r.sdsId)
          const state = t(r.status === 'issued' ? 'labels.issued' : 'labels.draft')
          return { id: r.id, revision: r, label: `${sds?.title ?? ''} · ${t('labels.version', { number: r.number })} · ${r.document.language} · ${state}` }
        })
        .sort((a, b) => a.label.localeCompare(b.label)),
    [data, t],
  )

  const chosen = versions.find((v) => v.id === source)
  const template = data?.templates.find((p) => p.id === paper)
  const preset = papers.find((p) => p.id === paper)
  const size = template?.paper ?? (preset ? { w: preset.w, h: preset.h } : { w: Number(custom.w), h: Number(custom.h) })
  const sized = size.w >= 10 && size.w <= 600 && size.h >= 10 && size.h <= 600

  const create = async () => {
    if (!active || !chosen) return
    setFailed(false)
    try {
      const id = await createLabel(workspace, {
        projectId: active.id,
        sdsRevisionId: chosen.id,
        name: chosen.revision.document.product.name || chosen.label,
        paper: size,
        elements: template?.elements,
        logo: chosen.revision.logo,
      })
      await navigate(`/labels/${id}`)
    } catch {
      setFailed(true)
    }
  }

  const columns = useMemo<Column<LabelRecord>[]>(
    () => [
      { id: 'name', label: t('labels.name'), fixed: true, value: (l) => l.name, cell: (l) => <Link className="underline" to={`/labels/${l.id}`}>{l.name}</Link>, className: 'whitespace-normal' },
      { id: 'size', label: t('labels.size'), value: (l) => `${l.paper.w} × ${l.paper.h} mm` },
      { id: 'sds', label: t('nav.sds'), value: (l) => versions.find((v) => v.id === l.sdsRevisionId)?.label ?? '', className: 'whitespace-normal max-sm:hidden' },
      { id: 'updated', label: t('labels.updated'), value: (l) => l.updatedAt.slice(0, 10), className: 'max-sm:hidden' },
    ],
    [t, versions],
  )

  return (
    <div className="grid min-w-0 gap-4 text-sm">
      <h1 className="text-xl font-semibold">{t('nav.labels')}</h1>
      {!active ? (
        <NeedProject />
      ) : (
        <>
          <section className="grid max-w-3xl gap-3 rounded-lg border p-3" aria-label={t('labels.new')}>
            <h2 className="text-base font-semibold">{t('labels.new')}</h2>
            {data && versions.length === 0 ? (
              <p>
                <Link className="underline" to="/sds">
                  {t('labels.needSds')}
                </Link>
              </p>
            ) : (
              <>
                <Choice id="label-sds" label={t('labels.sdsVersion')} value={source} onChange={setSource} options={versions.map((v) => [v.id, v.label])} />
                <Choice
                  id="label-paper"
                  label={t('labels.paper')}
                  value={paper}
                  onChange={setPaper}
                  options={[
                    ...papers.map((p): [string, string] => [p.id, `${p.w} × ${p.h} mm`]),
                    ['custom', t('labels.custom')],
                    ...(data?.templates ?? []).map((p): [string, string] => [p.id, t('labels.template', { name: p.name, w: p.paper.w, h: p.paper.h })]),
                  ]}
                />
                {paper === 'custom' && (
                  <div className="grid grid-cols-2 gap-3">
                    <Text id="paper-w" type="number" label={t('labels.width')} value={custom.w} onChange={(w) => setCustom((c) => ({ ...c, w }))} />
                    <Text id="paper-h" type="number" label={t('labels.height')} value={custom.h} onChange={(h) => setCustom((c) => ({ ...c, h }))} />
                  </div>
                )}
                {failed && <p className="text-destructive">{t('formulation.failed')}</p>}
                <Button className="justify-self-start" disabled={!chosen || !sized} onClick={() => void create()}>
                  {t('labels.create')}
                </Button>
              </>
            )}
          </section>
          <DataTable data={data?.labels ?? []} columns={columns} rowId={rowId} rowName={rowName} />
        </>
      )}
    </div>
  )
}
