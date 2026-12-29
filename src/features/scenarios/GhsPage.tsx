import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useStudio } from '@/app/context'
import { NeedProject } from '@/components/shared/NeedProject'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Field, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { databases } from '@/lib/db/db'
import { coverageOf, DatasetError, importDatasets, removeDataset } from '@/lib/db/datasets'

/** GHS facts are never bundled: the user imports files they are allowed to use. */
export function GhsPage() {
  const { t } = useTranslation()
  const { workspace, active } = useStudio()
  const [agreed, setAgreed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<{ code: string; detail: string } | null>(null)
  const datasets = useLiveQuery(
    () => databases[workspace].ghsDatasets.where('projectId').equals(active?.id ?? '').toArray(),
    [workspace, active?.id],
  )

  const substances = useLiveQuery(
    () => databases[workspace].substances.where('projectId').equals(active?.id ?? '').sortBy('cas'),
    [workspace, active?.id],
  )

  const load = async (file: File | undefined) => {
    if (!file || !active) return
    setError(null)
    setBusy(true)
    try {
      await importDatasets(workspace, active.id, file)
    } catch (e) {
      setError(e instanceof DatasetError ? { code: e.code, detail: e.detail } : { code: 'failed', detail: '' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="grid min-w-0 max-w-3xl gap-4 text-sm">
      <h1 className="text-xl font-semibold">{t('nav.ghs')}</h1>
      {!active ? (
        <NeedProject />
      ) : (
        <>
          <p>{t('ghs.intro')}</p>
          <p>
            {t('ghs.how')}{' '}
            <a
              className="underline"
              href="https://github.com/kent-tokyo/chemilva/tree/master/crates/chemilva-ghs"
              target="_blank"
              rel="noreferrer"
            >
              chemilva-ghs
            </a>
          </p>
          <Field orientation="horizontal">
            <Checkbox id="ghs-terms" checked={agreed} onCheckedChange={(v) => setAgreed(!!v)} />
            <FieldLabel htmlFor="ghs-terms">{t('ghs.agree')}</FieldLabel>
          </Field>
          <Field>
            <FieldLabel htmlFor="ghs-file">{t('ghs.file')}</FieldLabel>
            <Input
              id="ghs-file"
              type="file"
              accept=".json,application/json"
              disabled={!agreed || busy}
              onChange={(e) => {
                void load(e.target.files?.[0])
                e.target.value = ''
              }}
            />
          </Field>
          {error && (
            <Alert variant="destructive">
              <AlertDescription className="break-all">
                {t(`ghs.error_${error.code}`)} {error.detail}
              </AlertDescription>
            </Alert>
          )}
          {datasets?.length === 0 && <p className="text-muted-foreground">{t('ghs.none')}</p>}
          <ul className="grid gap-2">
            {datasets?.map((d) => (
              <li key={d.id} className="grid gap-1 rounded-lg border p-3 break-all">
                <span className="font-medium">{d.datasetId}</span>
                <span>
                  {d.publisher} · {d.jurisdiction} · {d.edition}
                </span>
                <span>{t('ghs.period', { from: d.availableFrom, until: d.availableUntil })}</span>
                <span>
                  {t('ghs.terms')}: {d.termsUrl}
                </span>
                <Coverage json={d.json} importedAt={d.importedAt} cas={(substances ?? []).map((x) => x.cas)} />
                <Button
                  variant="outline"
                  size="sm"
                  className="justify-self-start"
                  onClick={() => void removeDataset(workspace, d.id)}
                >
                  {t('ghs.remove')}
                </Button>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  )
}

const now = () => Date.now()

function Coverage({ json, importedAt, cas }: { json: string; importedAt: string; cas: string[] }) {
  const { t } = useTranslation()
  const { records, retrievedOn, found, missing } = coverageOf(json, cas)
  const days = Math.max(0, Math.floor((now() - Date.parse(retrievedOn)) / 86_400_000))
  return (
    <>
      <span>{t('ghs.records', { count: records })}</span>
      <span>{t('ghs.retrieved', { date: retrievedOn, days, imported: importedAt.slice(0, 10) })}</span>
      {cas.length > 0 && <span>{t('ghs.covered', { found, total: cas.length })}</span>}
      {missing.length > 0 && (
        <details>
          <summary className="cursor-pointer">{t('ghs.missing', { list: missing.length })}</summary>
          <p className="break-all">{missing.join(', ')}</p>
        </details>
      )}
    </>
  )
}
