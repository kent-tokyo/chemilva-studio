import { MAX_OCR_PAGES, ocrLanguages, ocrPdf, type OcrLanguage } from '@/lib/received/ocr'
import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router'
import { useStudio } from '@/app/context'
import { DataTable, type Column } from '@/components/shared/DataTable'
import { NeedProject } from '@/components/shared/NeedProject'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Field, FieldDescription, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Spinner } from '@/components/ui/spinner'
import { today } from '@/features/sds/download'
import { Choice, Text } from '@/features/sds/fields'
import { databases, type ReceivedDoc, type ReceivedKind } from '@/lib/db/db'
import { registerReceived, SameContent, StorageLimit } from '@/lib/db/received'
import { nameOf } from '@/lib/names'
import { ExtractError, findProductName } from '@/lib/received/extract'
import { readFile, type ReadResult } from './readFile'

const rowId = (r: ReceivedDoc) => r.id
const rowName = (r: ReceivedDoc) => `${r.productCode} ${r.productName}`

export function InboxPage() {
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const { workspace, active } = useStudio()
  const data = useLiveQuery(async () => {
    const db = databases[workspace]
    const id = active?.id ?? ''
    const [docs, suppliers] = await Promise.all([
      db.received.where('projectId').equals(id).toArray(),
      db.suppliers.where('projectId').equals(id).toArray(),
    ])
    return { docs, suppliers }
  }, [workspace, active?.id])
  const [file, setFile] = useState<{ name: string; type: string; data: ArrayBuffer; read: ReadResult } | null>(null)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  const empty = { kind: 'sds', supplier: 'none', code: '', name: '', issuedOn: '', receivedOn: today(), reviewBy: '' }
  const [form, setForm] = useState(empty)
  const set = (key: keyof typeof empty) => (value: string) => setForm((f) => ({ ...f, [key]: value }))

  const [language, setLanguage] = useState<OcrLanguage>(() => (i18n.language === 'zh-CN' ? 'chi_sim' : i18n.language === 'ja' ? 'jpn' : 'eng'))
  const [page, setPage] = useState('')

  const recognise = async () => {
    if (!file) return
    setProblem('')
    setBusy(true)
    try {
      const lines = await ocrPdf(new Uint8Array(file.data), language, (number, pages) => setPage(t('received.ocrPage', { number, pages })))
      if (lines.length === 0) return setProblem(t('received.ocrNothing'))
      setFile({ ...file, read: { ...file.read, lines } })
      setForm((f) => ({ ...f, name: f.name || (findProductName(lines)?.name ?? '') }))
    } catch (error) {
      const tooMany = error instanceof ExtractError && error.code === 'tooManyPages'
      setProblem(tooMany ? t('received.ocrTooMany', { max: MAX_OCR_PAGES }) : t('received.ocrFailed'))
    } finally {
      setBusy(false)
      setPage('')
    }
  }

  const choose = async (chosen: File | undefined) => {
    setFile(null)
    setProblem('')
    if (!chosen) return
    setBusy(true)
    try {
      const bytes = await chosen.arrayBuffer()
      const read = await readFile(chosen.name, bytes)
      setFile({ name: chosen.name, type: chosen.type, data: bytes, read })
      setForm((f) => ({
        ...f,
        name: f.name || read.productName || (findProductName(read.lines)?.name ?? ''),
        issuedOn: f.issuedOn || read.issuedOn,
      }))
    } catch (error) {
      setProblem(t(`received.error_${error instanceof ExtractError ? error.code : 'broken'}`))
    } finally {
      setBusy(false)
    }
  }

  const register = async () => {
    if (!file || !active) return
    setProblem('')
    setBusy(true)
    try {
      const id = await registerReceived(
        workspace,
        {
          projectId: active.id,
          kind: form.kind as ReceivedKind,
          supplierId: form.supplier === 'none' ? null : form.supplier,
          productCode: form.code.trim(),
          productName: form.name.trim(),
          issuedOn: form.issuedOn,
          receivedOn: form.receivedOn,
          reviewBy: form.reviewBy,
          lines: file.read.lines,
        },
        file,
      )
      await navigate(`/sds/inbox/${id}`)
    } catch (error) {
      if (error instanceof SameContent) setProblem(t('received.sameContent', { name: error.name_ }))
      else if (error instanceof StorageLimit) setProblem(t('received.storageLimit'))
      else setProblem(t('formulation.failed'))
    } finally {
      setBusy(false)
    }
  }

  const columns = useMemo<Column<ReceivedDoc>[]>(() => {
    const supplier = (r: ReceivedDoc) => {
      const found = data?.suppliers.find((s) => s.id === r.supplierId)
      return found ? nameOf(found) : ''
    }
    return [
      {
        id: 'code',
        label: t('received.productCode'),
        fixed: true,
        value: (r) => r.productCode,
        cell: (r) => (
          <Link className="underline" to={`/sds/inbox/${r.id}`}>
            {r.productCode}
          </Link>
        ),
      },
      { id: 'name', label: t('received.productName'), fixed: true, value: (r) => r.productName, className: 'whitespace-normal' },
      { id: 'kind', label: t('received.kind'), value: (r) => t(`received.kind_${r.kind}`), className: 'max-lg:hidden' },
      { id: 'supplier', label: t('formulation.supplier'), value: supplier, className: 'max-lg:hidden' },
      { id: 'issuedOn', label: t('received.issuedOn'), value: (r) => r.issuedOn, className: 'max-sm:hidden' },
      { id: 'reviewBy', label: t('received.reviewBy'), value: (r) => r.reviewBy, className: 'max-sm:hidden' },
      {
        id: 'status',
        label: t('formulation.status'),
        value: (r) => t(`received.status_${r.adoptedRevisionId ? 'adopted' : r.confirmedAt ? 'confirmed' : 'unconfirmed'}`),
      },
    ]
  }, [t, data])

  return (
    <div className="grid min-w-0 gap-4 text-sm">
      <h1 className="text-xl font-semibold">{t('nav.received')}</h1>
      {!active ? (
        <NeedProject />
      ) : (
        <>
          <section className="grid max-w-3xl gap-3 rounded-lg border p-3" aria-label={t('received.add')}>
            <h2 className="text-base font-semibold">{t('received.add')}</h2>
            <Field>
              <FieldLabel htmlFor="received-file">{t('received.file')}</FieldLabel>
              <Input
                id="received-file"
                type="file"
                accept=".pdf,.docx,.xlsx,.json"
                onChange={(e) => void choose(e.target.files?.[0])}
              />
              <FieldDescription>{t('received.fileHelp')}</FieldDescription>
            </Field>
            {busy && <Spinner />}
            {file && file.read.lines.length === 0 && (
              <Alert>
                <AlertDescription>{t('received.noText')}</AlertDescription>
              </Alert>
            )}
            {file && file.read.lines.length === 0 && /\.pdf$/i.test(file.name) && (
              <div className="grid gap-2 rounded-lg border p-3">
                <Choice
                  id="received-ocr"
                  label={t('received.ocrLanguage')}
                  value={language}
                  onChange={(value) => setLanguage(value as OcrLanguage)}
                  options={ocrLanguages.map((l) => [l, t(`received.ocr_${l}`)])}
                />
                <p className="text-muted-foreground">{t('received.ocrHelp')}</p>
                <Button variant="outline" className="justify-self-start" disabled={busy} onClick={() => void recognise()}>
                  {t('received.ocrRead')}
                </Button>
                <p role="status">{page}</p>
              </div>
            )}
            <div className="grid gap-3 sm:grid-cols-2">
              <Choice
                id="received-kind"
                label={t('received.kind')}
                value={form.kind}
                onChange={set('kind')}
                options={[
                  ['sds', t('received.kind_sds')],
                  ['ingredients', t('received.kind_ingredients')],
                ]}
              />
              <Choice
                id="received-supplier"
                label={t('formulation.supplier')}
                value={form.supplier}
                onChange={set('supplier')}
                options={[
                  ['none', t('formulation.noSupplier')],
                  ...(data?.suppliers ?? []).filter((s) => !s.archived).map((s): [string, string] => [s.id, nameOf(s)]),
                ]}
              />
              <Text id="received-code" label={t('received.productCode')} value={form.code} onChange={set('code')} />
              <Text id="received-name" label={t('received.productName')} value={form.name} onChange={set('name')} />
              <Text id="received-issued" type="date" label={t('received.issuedOn')} value={form.issuedOn} onChange={set('issuedOn')} />
              <Text id="received-received" type="date" label={t('received.receivedOn')} value={form.receivedOn} onChange={set('receivedOn')} />
              <Text id="received-review" type="date" label={t('received.reviewBy')} value={form.reviewBy} onChange={set('reviewBy')} />
            </div>
            {problem && (
              <Alert variant="destructive">
                <AlertDescription className="break-all">{problem}</AlertDescription>
              </Alert>
            )}
            <Button
              className="justify-self-start"
              disabled={!file || busy || !form.code.trim() || !form.name.trim() || !form.receivedOn}
              onClick={() => void register()}
            >
              {t('received.register')}
            </Button>
          </section>
          <DataTable data={data?.docs ?? []} columns={columns} rowId={rowId} rowName={rowName} />
        </>
      )}
    </div>
  )
}
