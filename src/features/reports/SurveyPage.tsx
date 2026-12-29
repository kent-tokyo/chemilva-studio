import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate, useParams } from 'react-router'
import { useStudio } from '@/app/context'
import { NeedProject } from '@/components/shared/NeedProject'
import { Button } from '@/components/ui/button'
import { useFormulations, type Formulations } from '@/features/items/useFormulations'
import { Choice, Text } from '@/features/sds/fields'
import { databases, type Survey } from '@/lib/db/db'
import { keepIssued, saveReport } from '@/lib/db/reports'
import { toCsv } from '@/lib/io/csv'
import { download } from '@/lib/io/download'
import { contentOf, defaultColumns, routeText, surveyColumns, walk, type SurveyColumn } from '@/lib/reports/model'
import { useReports } from './ContentsPage'
import { casIn, Checks, Grid, itemName, versionName } from './shared'
import { useTotals } from './useTotals'

export function SurveyPage() {
  const { t } = useTranslation()
  const { id } = useParams()
  const { active } = useStudio()
  const data = useFormulations()
  const reports = useReports()
  if (!active) return <NeedProject />
  if (!data || !reports) return <p>{t('common.loading')}</p>
  const saved = reports.find((r): r is Survey => r.id === id && r.kind === 'survey')
  if (id && !saved) return <p>{t('reports.notFound')}</p>
  return (
    <div className="grid min-w-0 gap-6 text-sm">
      <h1 className="text-xl font-semibold break-all">{saved ? saved.title : t('reports.newSurvey')}</h1>
      <SurveyForm key={saved?.id ?? 'new'} saved={saved} data={data} projectId={active.id} />
      {saved && <Answers survey={saved} data={data} />}
    </div>
  )
}

function SurveyForm({ saved, data, projectId }: { saved?: Survey; data: Formulations; projectId: string }) {
  const { t } = useTranslation()
  const { workspace } = useStudio()
  const navigate = useNavigate()
  const lists = useLiveQuery(() => databases[workspace].customerLists.where('projectId').equals(projectId).toArray(), [workspace, projectId])
  const [title, setTitle] = useState(saved?.title ?? '')
  const [customer, setCustomer] = useState(saved?.customer ?? '')
  const [dueOn, setDueOn] = useState(saved?.dueOn ?? '')
  const [substances, setSubstances] = useState(saved?.substances ?? '')
  const [revisionIds, setRevisionIds] = useState(saved?.revisionIds ?? [])
  const [columns, setColumns] = useState<string[]>(saved?.columns ?? defaultColumns)
  const [hidden, setHidden] = useState(saved?.hidden ?? [])
  const [problem, setProblem] = useState('')
  const [done, setDone] = useState(false)

  const products = [...data.items.values()].filter((i) => i.kind === 'product')
  const versions = products.flatMap((p) => data.of(p.id).filter((r) => r.status === 'issued'))
  const materials = [...data.items.values()].filter((i) => i.kind === 'material')

  const submit = async () => {
    setProblem('')
    setDone(false)
    if (!title.trim() || revisionIds.length === 0 || casIn(substances).length === 0) return setProblem(t('reports.surveyNeeds'))
    try {
      const id = await saveReport(workspace, saved?.id ?? null, {
        projectId,
        kind: 'survey',
        title,
        customer: customer.trim(),
        dueOn,
        revisionIds,
        substances,
        columns: surveyColumns.filter((c) => columns.includes(c)),
        hidden,
        issued: saved?.issued ?? [],
      })
      setDone(true)
      if (!saved) void navigate(`/reports/contents/${id}`, { replace: true })
    } catch {
      setProblem(t('formulation.failed'))
    }
  }

  return (
    <form
      className="grid gap-3 rounded-lg border p-3"
      aria-label={t('reports.survey')}
      onSubmit={(e) => {
        e.preventDefault()
        void submit()
      }}
    >
      <div className="grid gap-3 sm:grid-cols-3">
        <Text id="survey-title" label={t('reports.surveyTitle')} value={title} onChange={setTitle} />
        <Text id="survey-customer" label={t('reports.customer')} value={customer} onChange={setCustomer} />
        <Text id="survey-due" type="date" label={t('reports.dueOn')} value={dueOn} onChange={setDueOn} />
      </div>
      {versions.length === 0 ? (
        <p>{t('reports.needIssued')}</p>
      ) : (
        <Checks legend={t('reports.versions')} chosen={revisionIds} onChange={setRevisionIds} options={versions.map((v) => [v.id, versionName(data, v.id)])} />
      )}
      {lists && lists.length > 0 && (
        <Choice
          id="survey-list"
          label={t('reports.fromList')}
          value=""
          onChange={(listId) => {
            const list = lists.find((l) => l.id === listId)
            if (list) setSubstances((old) => casIn(`${old}\n${list.rules.map((r) => r.cas).join('\n')}`).join('\n'))
          }}
          options={lists.map((l) => [l.id, `${l.customer} ${l.name}`])}
        />
      )}
      <Text id="survey-cas" multiline label={t('reports.substances')} help={t('reports.substancesHelp')} value={substances} onChange={setSubstances} />
      <Checks legend={t('reports.columns')} chosen={columns} onChange={setColumns} options={surveyColumns.map((c) => [c, t(`reports.column.${c}`)])} />
      {materials.length > 0 && (
        <Checks legend={t('reports.hidden')} chosen={hidden} onChange={setHidden} options={materials.map((m) => [m.id, itemName(data, m.id)])} />
      )}
      {problem && (
        <p role="alert" className="text-destructive">
          {problem}
        </p>
      )}
      {done && <p role="status">{t('reports.saved')}</p>}
      <Button type="submit" className="justify-self-start">
        {t('project.save')}
      </Button>
    </form>
  )
}

/** The inside view and the customer file, both from the saved survey. */
function Answers({ survey, data }: { survey: Survey; data: Formulations }) {
  const { t, i18n } = useTranslation()
  const { workspace } = useStudio()
  const totals = useTotals(survey.revisionIds, data)
  const received = useLiveQuery(() => databases[workspace].received.where('projectId').equals(survey.projectId).toArray(), [workspace, survey.projectId])
  const [failed, setFailed] = useState(false)
  if (!totals || !received) return <p>{t('common.loading')}</p>

  const cas = casIn(survey.substances)
  const nameOf = new Map([...data.substances.values()].map((s) => [s.cas, s.name]))
  const hidden = new Set(survey.hidden)
  const walks = new Map(survey.revisionIds.map((id) => [id, walk(id, data.revisions)]))
  const idOf = new Map([...data.substances.values()].map((s) => [s.cas, s.id]))

  const rows = survey.revisionIds.flatMap((revisionId) => {
    const revision = data.revisions.get(revisionId)
    const item = revision && data.items.get(revision.itemId)
    const outcome = totals.get(revisionId)
    return cas.map((number) => {
      const answer = outcome?.ok ? contentOf(outcome.expansion, number) : { status: 'failed' as const, content: '' }
      const routes = walks.get(revisionId)!.routes.filter((r) => r.substanceId === idOf.get(number))
      const text = (masked: Set<string>, withAmounts: boolean) =>
        [
          ...new Set(
            routes.map((r) => {
              // Inside, each level shows what was entered there.
              const amounts = new Map(r.steps.map((s) => [s.itemId, s.entered]))
              const nameAt = (i: string) => (withAmounts && amounts.get(i) ? `${itemName(data, i)} (${amounts.get(i)})` : itemName(data, i))
              const route = routeText(r.steps, nameAt, masked, t('reports.notDisclosed'), t('reports.direct'))
              return withAmounts && r.entered ? `${route}: ${r.entered}` : route
            }),
          ),
        ].join('; ')
      return {
        key: `${revisionId}:${number}`,
        inside: text(new Set(), true),
        outside: {
          product: item ? `${item.code} ${item.name}` : '',
          version: revision ? `v${revision.number}` : '',
          cas: number,
          name: nameOf.get(number) ?? '',
          content: answer.content,
          status: t(`reports.status.${answer.status}`),
          route: text(hidden, false),
        } satisfies Record<SurveyColumn, string>,
      }
    })
  })

  const reached = survey.revisionIds.flatMap((id) => walks.get(id)!.materials)
  const gaps = new Map<string, { itemId: string | null; reason: 'undisclosed' | 'noAmount' | 'noEvidence' }>()
  for (const id of survey.revisionIds) for (const g of walks.get(id)!.gaps) gaps.set(`${g.itemId}:${g.reason}`, g)
  const evidence = received.filter((d) => reached.some((m) => m.revisionId === d.adoptedRevisionId))
  for (const m of reached) {
    if (!evidence.some((d) => d.adoptedRevisionId === m.revisionId)) gaps.set(`${m.itemId}:noEvidence`, { itemId: m.itemId, reason: 'noEvidence' })
  }
  const supplierOf = (itemId: string | null) => data.suppliers.get((itemId && data.items.get(itemId)?.supplierId) || '')?.name ?? ''

  const issue = async () => {
    setFailed(false)
    const csv = toCsv([survey.columns.map((c) => t(`reports.column.${c}`)), ...rows.map((r) => survey.columns.map((c) => r.outside[c]))])
    try {
      await keepIssued(workspace, survey.id, csv)
      download(csv, 'text/csv', 'content-survey.csv')
    } catch {
      setFailed(true)
    }
  }
  const original = async (attachmentId: string) => {
    const file = await databases[workspace].attachments.get(attachmentId)
    if (file) download(file.data, file.mimeType, file.name)
  }

  return (
    <>
      <section className="grid min-w-0 gap-2">
        <h2 className="text-base font-semibold">{t('reports.inside')}</h2>
        <Grid
          label={t('reports.inside')}
          head={[t('reports.column.product'), t('reports.column.cas'), t('reports.column.content'), t('reports.column.status'), t('reports.routes')]}
          rows={rows.map((r) => [`${r.outside.product} ${r.outside.version}`, `${r.outside.cas} ${r.outside.name}`, r.outside.content, r.outside.status, r.inside])}
        />
      </section>
      <section className="grid gap-1">
        <h2 className="text-base font-semibold">{t('reports.gaps')}</h2>
        <ul aria-label={t('reports.gaps')} className="list-disc pl-5">
          {gaps.size === 0 && <li>{t('reports.noGaps')}</li>}
          {[...gaps].map(([key, g]) => (
            <li key={key}>
              {supplierOf(g.itemId) || t('reports.noSupplier')} / {g.itemId ? itemName(data, g.itemId) : t('reports.ownRows')}: {t(`reports.gap.${g.reason}`)}
            </li>
          ))}
        </ul>
      </section>
      <section className="grid justify-items-start gap-1">
        <h2 className="text-base font-semibold">{t('reports.evidence')}</h2>
        {evidence.length === 0 && <p className="text-muted-foreground">{t('reports.noEvidence')}</p>}
        {evidence.map((d) => (
          <Button key={d.id} variant="link" className="h-auto p-0 text-left whitespace-normal" onClick={() => void original(d.attachmentId)}>
            {d.productCode} {d.productName} ({d.issuedOn || d.receivedOn})
          </Button>
        ))}
      </section>
      <section className="grid min-w-0 gap-2">
        <h2 className="text-base font-semibold">{t('reports.outside')}</h2>
        <p className="text-muted-foreground">{t('reports.outsideHelp')}</p>
        {survey.columns.length === 0 ? (
          <p>{t('reports.noColumns')}</p>
        ) : (
          <>
            <Grid label={t('reports.outside')} head={survey.columns.map((c) => t(`reports.column.${c}`))} rows={rows.map((r) => survey.columns.map((c) => r.outside[c]))} />
            <Button className="justify-self-start" disabled={rows.some((r) => !totals.get(r.key.split(':')[0]!)?.ok)} onClick={() => void issue()}>
              {t('reports.issue')}
            </Button>
          </>
        )}
        {failed && (
          <p role="alert" className="text-destructive">
            {t('formulation.failed')}
          </p>
        )}
        <ul aria-label={t('reports.issuedFiles')}>
          {survey.issued.map((file, i) => (
            <li key={i}>
              <Button variant="link" className="h-auto p-0" onClick={() => download(file.csv, 'text/csv', 'content-survey.csv')}>
                {new Date(file.at).toLocaleString(i18n.language)}
              </Button>
            </li>
          ))}
        </ul>
      </section>
    </>
  )
}
