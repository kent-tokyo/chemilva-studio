import { nameOf } from '@/lib/names'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { useStudio } from '@/app/context'
import { NeedProject } from '@/components/shared/NeedProject'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Field, FieldDescription, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { useFormulations } from '@/features/items/useFormulations'
import { createSds } from '@/lib/db/sds'
import { sdsFromMhlw, sdsRoundtrip, type PathValue } from '@/lib/engine/client'
import { applyCandidates, candidateKeys } from '@/lib/sds/candidates'
import { documentLanguages, documentSchema, emptyDocument, type DocumentLanguage, type SdsDocument } from '@/lib/sds/model'
import { today } from './download'
import { Choice } from './fields'
import { loadCandidates } from './loadCandidates'

const jurisdictions = ['JP', 'US', 'EU', 'CN'] as const

export function SdsNewPage() {
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const fromFile = useSearchParams()[0].get('from') === 'file'
  const { workspace, active } = useStudio()
  const data = useFormulations()
  const [chosen, setChosen] = useState('')
  const [supplierId, setSupplier] = useState('none')
  const [jurisdiction, setJurisdiction] = useState<string>('JP')
  const [language, setLanguage] = useState<DocumentLanguage>(
    documentLanguages.find((l) => l === i18n.language) ?? 'en',
  )
  const [template, setTemplate] = useState('candidates')
  const [format, setFormat] = useState<'studio' | 'mhlw'>('studio')
  const [imported, setImported] = useState<{ document: SdsDocument; lost: PathValue[] } | null>(null)
  const [problem, setProblem] = useState('')
  const [busy, setBusy] = useState(false)

  const issued = [...(data?.revisions.values() ?? [])]
    .filter((r) => r.status === 'issued' && data!.items.get(r.itemId)?.kind === 'product')
    .map((r) => ({ revision: r, item: data!.items.get(r.itemId)! }))
    .sort((a, b) => a.item.code.localeCompare(b.item.code) || b.revision.number - a.revision.number)
  const target = issued.find((x) => x.revision.id === chosen) ?? issued[0]

  const read = async (file: File | undefined) => {
    setImported(null)
    setProblem('')
    if (!file) return
    if (file.size > 2_000_000) return setProblem(t('sds.fileTooLarge'))
    const text = await file.text()
    let raw: unknown
    let lost: PathValue[] = []
    if (format === 'mhlw') {
      const answer = await sdsFromMhlw(text)
      if (!answer.ok) return setProblem(answer.message)
      raw = answer.value.document
      lost = answer.value.text_only
    } else {
      const answer = await sdsRoundtrip(text)
      if (!answer.ok) return setProblem(answer.message)
      raw = answer.value
    }
    const parsed = documentSchema.safeParse(raw)
    if (!parsed.success || parsed.data.sections.length !== 16) return setProblem(t('sds.unreadable'))
    setImported({ document: parsed.data, lost })
  }

  const create = async () => {
    if (!data || !active || !target) return
    setBusy(true)
    setProblem('')
    try {
      const { item, revision } = target
      let document: SdsDocument
      if (fromFile) {
        if (!imported) return
        document = imported.document
      } else {
        document = emptyDocument(`${item.code}-SDS`, language, jurisdiction, today())
        document.product = { ...document.product, id: item.code, name: nameOf(item, language) }
        const supplier = data.suppliers.get(supplierId)
        if (supplier) document.supplier.name = nameOf(supplier, language)
        if (template === 'candidates') {
          const candidates = await loadCandidates({
            workspace,
            item,
            revision,
            substances: data.substances,
            jurisdiction,
            language,
            author: supplier ? nameOf(supplier, language) : active.name,
            today: today(),
          })
          document = applyCandidates(document, candidates, candidateKeys(candidates))
        }
      }
      const id = await createSds(workspace, {
        projectId: active.id,
        itemId: item.id,
        productRevisionId: revision.id,
        title: `${item.code} ${nameOf(item, document.language)} (${document.jurisdiction}, ${document.language})`,
        document,
      })
      await navigate(`/sds/${id}/edit`)
    } catch {
      setProblem(t('sds.failed'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="grid min-w-0 max-w-2xl gap-4">
      <h1 className="text-xl font-semibold">{t(fromFile ? 'sds.importFile' : 'sds.new')}</h1>
      {!active ? (
        <NeedProject />
      ) : data && issued.length === 0 ? (
        <Alert>
          <AlertDescription>
            {t('sds.needProduct')}{' '}
            <Link className="underline" to="/products">
              {t('nav.products')}
            </Link>
          </AlertDescription>
        </Alert>
      ) : (
        <>
          <Choice
            id="sds-product"
            label={t('sds.productRevision')}
            value={target?.revision.id ?? ''}
            onChange={setChosen}
            options={issued.map(({ item, revision }) => [revision.id, `${item.code} ${nameOf(item)} v${revision.number}`])}
          />
          {fromFile ? (
            <>
              <Choice
                id="sds-format"
                label={t('sds.format')}
                value={format}
                onChange={(v) => {
                  setFormat(v as 'studio' | 'mhlw')
                  setImported(null)
                }}
                options={[
                  ['studio', t('sds.formatStudio')],
                  ['mhlw', t('sds.formatMhlw')],
                ]}
              />
              <Field>
                <FieldLabel htmlFor="sds-file">{t('sds.file')}</FieldLabel>
                <Input
                  key={format}
                  id="sds-file"
                  type="file"
                  accept=".json,application/json"
                  onChange={(e) => void read(e.target.files?.[0])}
                />
              </Field>
              {imported && imported.lost.length > 0 && (
                <Alert>
                  <AlertDescription>
                    <p>{t('sds.textOnly', { number: imported.lost.length })}</p>
                    <ul className="max-h-48 overflow-auto break-all">
                      {imported.lost.map((l) => (
                        <li key={l.path}>{l.path}</li>
                      ))}
                    </ul>
                  </AlertDescription>
                </Alert>
              )}
            </>
          ) : (
            <>
              <Choice
                id="sds-supplier"
                label={t('sds.supplier')}
                value={supplierId}
                onChange={setSupplier}
                options={[
                  ['none', t('sds.supplierLater')],
                  ...[...(data?.suppliers.values() ?? [])].filter((s) => !s.archived).map((s): [string, string] => [s.id, nameOf(s)]),
                ]}
              />
              <Choice
                id="sds-jurisdiction"
                label={t('sds.jurisdiction')}
                value={jurisdiction}
                onChange={setJurisdiction}
                options={jurisdictions.map((j) => [j, j])}
              />
              <Choice
                id="sds-language"
                label={t('sds.language')}
                value={language}
                onChange={(v) => setLanguage(v as DocumentLanguage)}
                options={[
                  ['en', 'English'],
                  ['ja', '日本語'],
                  ['zh-CN', '简体中文'],
                ]}
              />
              <Choice
                id="sds-template"
                label={t('sds.template')}
                value={template}
                onChange={setTemplate}
                options={[
                  ['candidates', t('sds.templateCandidates')],
                  ['blank', t('sds.templateBlank')],
                ]}
              />
              <FieldDescription>{t('sds.newHelp')}</FieldDescription>
            </>
          )}
          {problem && (
            <Alert variant="destructive">
              <AlertDescription className="break-all">{problem}</AlertDescription>
            </Alert>
          )}
          <Button className="justify-self-start" disabled={busy || !target || (fromFile && !imported)} onClick={() => void create()}>
            {t(busy ? 'common.loading' : 'sds.create')}
          </Button>
        </>
      )}
    </div>
  )
}
