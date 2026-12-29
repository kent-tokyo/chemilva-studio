import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate, useParams } from 'react-router'
import { useStudio } from '@/app/context'
import { NeedProject } from '@/components/shared/NeedProject'
import { Button } from '@/components/ui/button'
import { SdsLink } from '@/features/inventory/SdsLink'
import { useStock, type Stock } from '@/features/inventory/useStock'
import { Choice, Text } from '@/features/sds/fields'
import { saveWork, type WorkInput } from '@/lib/db/inventory'
import type { Work } from '@/lib/db/db'
import { units, ventilations, workStatus, type Unit } from '@/lib/inventory/model'

export function WorkPage() {
  const { t } = useTranslation()
  const { id } = useParams()
  const { active } = useStudio()
  const stock = useStock()
  if (!active) return <NeedProject />
  if (!stock) return <p>{t('common.loading')}</p>
  const work = stock.works.find((w) => w.id === id)
  if (id && !work) return <p>{t('safety.notFound')}</p>
  return <Form key={id ?? 'new'} stock={stock} work={work} projectId={active.id} />
}

const blank: WorkInput = {
  title: '',
  itemId: '',
  revisionId: '',
  unit: 'L',
  description: '',
  amount: '',
  frequency: '',
  duration: '',
  ventilation: 'unknown',
  measures: '',
  evidence: '',
  reviewer: '',
  nextReviewOn: '',
  method: { name: '', version: '', result: '' },
}

function Form({ stock, work, projectId }: { stock: Stock; work: Work | undefined; projectId: string }) {
  const { t, i18n } = useTranslation()
  const { workspace } = useStudio()
  const navigate = useNavigate()
  const [value, setValue] = useState<WorkInput>(() => {
    if (!work) return blank
    const { title, itemId, revisionId, unit, description, amount, frequency, duration, ventilation, measures, evidence, reviewer, nextReviewOn, method } = work
    return { title, itemId, revisionId, unit, description, amount, frequency, duration, ventilation, measures, evidence, reviewer, nextReviewOn, method }
  })
  const [problem, setProblem] = useState('')
  const [saved, setSaved] = useState(false)
  const set = (patch: Partial<WorkInput>) => {
    setValue((v) => ({ ...v, ...patch }))
    setSaved(false)
  }
  const versions = stock.revisions.filter((r) => r.status === 'issued' && stock.items.some((i) => i.id === r.itemId))
  const { status, missing } = workStatus(value)
  const text = (key: 'description' | 'amount' | 'frequency' | 'duration' | 'measures' | 'evidence' | 'reviewer' | 'nextReviewOn', multiline = false, type?: string) => (
    <Text id={`work-${key}`} label={t(`safety.field.${key}`)} value={value[key]} multiline={multiline} type={type} onChange={(v) => set({ [key]: v })} />
  )
  const submit = async () => {
    setProblem('')
    if (!value.title.trim() || !value.revisionId) return setProblem(t('safety.required'))
    try {
      const id = await saveWork(workspace, projectId, work?.id ?? null, value)
      setSaved(true)
      if (!work) await navigate(`/safety/${id}`, { replace: true })
    } catch {
      setProblem(t('formulation.failed'))
    }
  }
  return (
    <form
      className="grid max-w-3xl min-w-0 gap-3 text-sm"
      onSubmit={(e) => {
        e.preventDefault()
        void submit()
      }}
    >
      <h1 className="text-xl font-semibold break-words">{work ? work.title : t('safety.new')}</h1>
      <p role="status" data-testid="work-status">
        <strong>{t(`safety.status.${status}`)}</strong>
        {missing.length > 0 && ` · ${t('safety.missing')}: ${missing.map((m) => t(`safety.field.${m}`)).join(', ')}`}
      </p>
      {value.revisionId && <SdsLink stock={stock} itemId={value.itemId} revisionId={value.revisionId} />}
      {value.revisionId && stock.revised(value.itemId, value.revisionId) && <p className="text-destructive">{t('safety.revised')}</p>}
      <Text id="work-title" label={t('safety.title')} value={value.title} onChange={(title) => set({ title })} />
      <Choice
        id="work-product"
        label={t('inventory.product')}
        value={value.revisionId}
        onChange={(revisionId) => set({ revisionId, itemId: versions.find((r) => r.id === revisionId)?.itemId ?? '' })}
        options={versions.map((r) => [r.id, stock.productName(r.itemId, r.id)])}
      />
      {versions.length === 0 && <p>{t('inventory.needProduct')}</p>}
      {text('description', true)}
      <div className="grid grid-cols-[1fr_6rem] gap-2">
        {text('amount')}
        <Choice id="work-unit" label={t('inventory.unit')} value={value.unit} onChange={(u) => set({ unit: u as Unit })} options={units.map((u) => [u, u])} />
      </div>
      {text('frequency')}
      {text('duration')}
      <Choice
        id="work-ventilation"
        label={t('safety.field.ventilation')}
        value={value.ventilation}
        onChange={(ventilation) => set({ ventilation })}
        options={ventilations.map((v) => [v, t(`safety.ventilationKind.${v}`)])}
      />
      {text('measures', true)}
      {text('evidence', true)}
      {text('reviewer')}
      {text('nextReviewOn', false, 'date')}
      <fieldset className="grid gap-3 rounded-lg border p-3">
        <legend className="px-1 font-medium">{t('safety.method')}</legend>
        <p className="text-muted-foreground">{t('safety.methodHelp')}</p>
        {(['name', 'version', 'result'] as const).map((k) => (
          <Text key={k} id={`method-${k}`} label={t(`safety.methodField.${k}`)} value={value.method[k]} onChange={(v) => set({ method: { ...value.method, [k]: v } })} />
        ))}
      </fieldset>
      {problem && (
        <p role="alert" className="text-destructive">
          {problem}
        </p>
      )}
      <Button type="submit" className="justify-self-start">
        {t('common.save')}
      </Button>
      {saved && <p role="status">{t('safety.saved')}</p>}
      {work && work.history.length > 0 && (
        <section className="grid gap-1" aria-label={t('safety.history')}>
          <h2 className="text-base font-semibold">{t('safety.history')}</h2>
          <ul>
            {[...work.history].reverse().map((h) => (
              <li key={h.at}>
                {new Date(h.at).toLocaleString(i18n.language)} · {h.reviewer || '—'} · {h.measures || '—'}
              </li>
            ))}
          </ul>
        </section>
      )}
    </form>
  )
}
