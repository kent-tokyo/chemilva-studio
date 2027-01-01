import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { useStudio } from '@/app/context'
import { DataTable, type Column } from '@/components/shared/DataTable'
import { NeedProject } from '@/components/shared/NeedProject'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Field, FieldDescription, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { useLabel, useLaws } from '@/features/regulations/useLaws'
import { Choice, Text } from '@/features/sds/fields'
import { databases, type RegDataset } from '@/lib/db/db'
import { AssessFailed, DatasetRefused, importDataset, MAX_DATASET_BYTES, runAssessment, snapshotsOf } from '@/lib/db/impact'
import { comparable } from '@/lib/impact/model'
import { joinSnapshots } from '@/lib/impact/own'

const rowId = (d: RegDataset) => d.id
const rowName = (d: RegDataset) => d.name
const today = () => new Date().toLocaleDateString('sv-SE')

export function DatasetsPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { workspace, active } = useStudio()
  const { labels, own } = useLaws()
  const label = useLabel(labels)
  const datasets = useLiveQuery(
    () => databases[workspace].regDatasets.where('projectId').equals(active?.id ?? '').sortBy('importedAt'),
    [workspace, active?.id],
  )
  const [name, setName] = useState('')
  const [files, setFiles] = useState<File[]>([])
  const [previous, setPrevious] = useState('')
  const [current, setCurrent] = useState('')
  const [asOf, setAsOf] = useState(today)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const columns = useMemo<Column<RegDataset>[]>(() => {
    const each = (d: RegDataset, of: (s: ReturnType<typeof snapshotsOf>[number]) => string) =>
      snapshotsOf(d).map(of).join(' / ')
    const column = (id: string, header: string, of: Parameters<typeof each>[1], className?: string): Column<RegDataset> => ({
      id,
      label: header,
      value: (d) => each(d, of),
      className: `whitespace-normal ${className ?? ''}`,
    })
    return [
      { id: 'name', label: t('impact.datasetName'), fixed: true, value: rowName, className: 'whitespace-normal' },
      column('law', t('impact.law'), (s) => label(s.law)),
      { id: 'used', label: t('impact.usedFor'), value: (d) => own?.used.get(d.id)?.map(label).join(' / ') ?? '', className: 'whitespace-normal' },
      column('publisher', t('impact.publisher'), (s) => `${s.source.publisher}: ${s.source.title}`),
      column('retrieved', t('impact.retrieved'), (s) => s.source.retrieved_on, 'max-sm:hidden'),
      column('age', t('impact.daysSince'), (s) => String(Math.max(0, Math.floor((Date.parse(today()) - Date.parse(s.source.retrieved_on)) / 86_400_000)))),
      column('coverage', t('impact.coverage'), (s) => `${s.coverage.from} – ${s.coverage.until ?? ''}`, 'max-sm:hidden'),
      column('entries', t('impact.entries'), (s) => String(s.entries.length), 'max-sm:hidden'),
      { ...column('url', t('impact.sourceUrl'), (s) => s.source.url), hidden: true },
    ]
  }, [t, label, own])

  const add = async () => {
    if (!active || !files.length) return
    setError('')
    setBusy(true)
    try {
      if (files.reduce((sum, f) => sum + f.size, 0) > MAX_DATASET_BYTES) throw new DatasetRefused(t('impact.tooLarge'))
      const texts = await Promise.all(files.map((f) => f.text()))
      let joined: string
      try {
        joined = joinSnapshots(texts)
      } catch {
        throw new DatasetRefused(t('impact.notJson'))
      }
      await importDataset(workspace, active.id, name.trim() || files[0]!.name, joined)
      setName('')
    } catch (e) {
      setError(e instanceof DatasetRefused ? t('impact.refused', { reason: e.message }) : t('formulation.failed'))
    }
    setBusy(false)
  }

  const before = datasets?.find((d) => d.id === previous)
  const after = datasets?.find((d) => d.id === current)
  const ready = Boolean(before && after && comparable(snapshotsOf(before), snapshotsOf(after)))

  const compare = async () => {
    if (!active || !before || !after) return
    setError('')
    setBusy(true)
    try {
      const id = await runAssessment(workspace, active.id, before, after, asOf)
      await navigate(`/impact/${id}`)
    } catch (e) {
      setError(e instanceof AssessFailed ? t('impact.assessFailed', { reason: e.message }) : t('formulation.failed'))
      setBusy(false)
    }
  }

  const options = (datasets ?? []).map((d): [string, string] => [d.id, d.name])

  return (
    <div className="grid min-w-0 gap-4 text-sm">
      <h1 className="text-xl font-semibold">{t('nav.datasets')}</h1>
      {!active ? (
        <NeedProject />
      ) : (
        <>
          {error && (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
          <div className="grid gap-4 lg:grid-cols-2">
            <section className="grid content-start gap-3 rounded-lg border p-3" aria-label={t('impact.import')}>
              <h2 className="text-base font-semibold">{t('impact.import')}</h2>
              <Text id="dataset-name" label={t('impact.datasetName')} value={name} onChange={setName} />
              <Field>
                <FieldLabel htmlFor="dataset-file">{t('impact.datasetFile')}</FieldLabel>
                <Input id="dataset-file" type="file" multiple accept=".json,application/json" onChange={(e) => setFiles([...(e.target.files ?? [])])} />
                <FieldDescription>{t('impact.datasetHelp')}</FieldDescription>
              </Field>
              <Button className="justify-self-start" disabled={!files.length || busy} onClick={() => void add()}>
                {t('impact.add')}
              </Button>
            </section>
            <section className="grid content-start gap-3 rounded-lg border p-3" aria-label={t('impact.compare')}>
              <h2 className="text-base font-semibold">{t('impact.compare')}</h2>
              <Choice id="previous" label={t('impact.previous')} value={previous} onChange={setPrevious} options={options} />
              <Choice id="current" label={t('impact.current')} value={current} onChange={setCurrent} options={options} />
              <Text id="as-of" type="date" label={t('impact.asOf')} value={asOf} onChange={setAsOf} />
              {before && after && !ready && <p className="text-destructive">{t('impact.notComparable')}</p>}
              <Button className="justify-self-start" disabled={!ready || !asOf || busy} onClick={() => void compare()}>
                {t('impact.run')}
              </Button>
            </section>
          </div>
          <DataTable data={datasets ?? []} columns={columns} rowId={rowId} rowName={rowName} />
        </>
      )}
    </div>
  )
}
