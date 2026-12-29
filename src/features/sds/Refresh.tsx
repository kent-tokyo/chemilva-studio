import { RefreshCw } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useStudio } from '@/app/context'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Field, FieldLabel } from '@/components/ui/field'
import type { Formulations } from '@/features/items/useFormulations'
import type { SdsRecord, SdsRevision } from '@/lib/db/db'
import { saveSdsDraft } from '@/lib/db/sds'
import { applyCandidates, candidateValue, changedKeys, documentValue, type CandidateKey, type Candidates } from '@/lib/sds/candidates'
import type { SdsDocument } from '@/lib/sds/model'
import { today } from './download'
import { Choice } from './fields'
import { loadCandidates } from './loadCandidates'

const show = (value: unknown) => (typeof value === 'string' ? value : JSON.stringify(value, null, 1))

/** Candidates never overwrite what the author typed without showing the difference first. */
export function Refresh(props: {
  record: SdsRecord
  revision: SdsRevision
  document: SdsDocument
  manual: string[]
  data: Formulations
  change: (document: SdsDocument) => void
}) {
  const { t } = useTranslation()
  const { workspace, active } = useStudio()
  const [open, setOpen] = useState(false)
  const [chosen, setChosen] = useState('')
  const [found, setFound] = useState<{ candidates: Candidates; productRevisionId: string } | null>(null)
  const [accepted, setAccepted] = useState<CandidateKey[]>([])
  const [failed, setFailed] = useState(false)
  const { data, record, document: d } = props
  const item = data.items.get(record.itemId)
  const issued = data.of(record.itemId).filter((r) => r.status === 'issued').reverse()
  const target = issued.find((r) => r.id === chosen) ?? issued[0]

  const compare = async () => {
    if (!item || !target) return
    setFailed(false)
    try {
      const candidates = await loadCandidates({
        workspace,
        item,
        revision: target,
        substances: data.substances,
        jurisdiction: d.jurisdiction,
        language: d.language,
        author: d.supplier.name || active?.name || item.code,
        today: today(),
      })
      setFound({ candidates, productRevisionId: target.id })
      setAccepted(changedKeys(d, candidates).filter((key) => !props.manual.includes(key)))
    } catch {
      setFailed(true)
    }
  }

  const apply = async () => {
    if (!found) return
    props.change(applyCandidates(d, found.candidates, accepted))
    await saveSdsDraft(workspace, props.revision.id, { productRevisionId: found.productRevisionId })
    setOpen(false)
  }

  const keys = found ? changedKeys(d, found.candidates) : []
  const label = (key: CandidateKey) =>
    key === 'product' || key === 'composition'
      ? t(`sds.key_${key}`)
      : `${key.slice(8)}. ${t(`sdsDoc.section${key.slice(8)}` as 'sdsDoc.section1')}`

  return (
    <>
      <Button
        size="sm"
        variant="outline"
        onClick={() => {
          setFound(null)
          setOpen(true)
        }}
      >
        <RefreshCw aria-hidden />
        {t('sds.refresh')}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{t('sds.refresh')}</DialogTitle>
            <DialogDescription>{t('sds.refreshHelp')}</DialogDescription>
          </DialogHeader>
          <Choice
            id="refresh-revision"
            label={t('sds.productRevision')}
            value={target?.id ?? ''}
            onChange={(v) => {
              setChosen(v)
              setFound(null)
            }}
            options={issued.map((r) => [r.id, `${item?.code ?? ''} v${r.number}`])}
          />
          {failed && <p role="alert">{t('sds.failed')}</p>}
          {found && keys.length === 0 && <p>{t('sds.noChanges')}</p>}
          {found && found.candidates.omitted.length > 0 && <p>{t('sds.omitted', { lines: found.candidates.omitted.join(', ') })}</p>}
          {found &&
            keys.map((key) => (
              <div key={key} className="grid gap-1 rounded-lg border p-2 text-sm">
                <Field orientation="horizontal">
                  <Checkbox
                    id={`accept-${key}`}
                    checked={accepted.includes(key)}
                    onCheckedChange={(on) => setAccepted((a) => (on ? [...a, key] : a.filter((k) => k !== key)))}
                  />
                  <FieldLabel htmlFor={`accept-${key}`}>
                    {label(key)}
                    {props.manual.includes(key) && ` (${t('sds.handEdited')})`}
                  </FieldLabel>
                </Field>
                <div className="grid gap-2 sm:grid-cols-2">
                  {(
                    [
                      ['current', documentValue(d, key)],
                      ['candidate', candidateValue(found.candidates, key)],
                    ] as const
                  ).map(([side, value]) => (
                    <div key={side} className="min-w-0">
                      <p className="font-medium">{t(`sds.${side}`)}</p>
                      <pre className="bg-muted max-h-40 overflow-auto rounded p-2 text-xs break-all whitespace-pre-wrap">
                        {show(value) || '—'}
                      </pre>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          <DialogFooter>
            <Button variant="outline" disabled={!target} onClick={() => void compare()}>
              {t('sds.compare')}
            </Button>
            <Button disabled={!found || accepted.length === 0} onClick={() => void apply()}>
              {t('sds.apply')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
