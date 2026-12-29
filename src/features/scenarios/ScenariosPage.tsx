import { nameOf } from '@/lib/names'
import { useLiveQuery } from 'dexie-react-hooks'
import { ArrowLeft } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate, useParams } from 'react-router'
import { useStudio } from '@/app/context'
import { Alert, AlertDescription } from '@/components/ui/alert'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Field, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { LineEditor } from '@/features/items/LineEditor'
import { useFormulations, type Formulations } from '@/features/items/useFormulations'
import { useIsMobile } from '@/hooks/use-mobile'
import { databases, type Answer, type EvaluationInput, type Item, type Scenario } from '@/lib/db/db'
import { InvalidLines } from '@/lib/db/formulations'
import { adoptScenario, discardScenario, DraftExists, saveInput, saveScenario, startScenario } from '@/lib/db/scenarios'
import { emptyInput, factKeys } from '@/lib/evaluation/input'
import { Results, type Column } from './Results'
import { Review } from './Reviews'

const slots = ['a', 'b'] as const

export function ScenariosPage() {
  const { t } = useTranslation()
  const { id = '' } = useParams()
  const data = useFormulations()
  const item = data?.items.get(id)
  if (!data) return <p>{t('common.loading')}</p>
  if (!item || item.kind !== 'product') return <p>{t('formulation.notFound')}</p>
  return <Compare key={item.id} item={item} data={data} />
}

function Compare({ item, data }: { item: Item; data: Formulations }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { workspace } = useStudio()
  const mobile = useIsMobile()
  const [asOf, setAsOf] = useState(() => new Date().toLocaleDateString('sv-SE'))
  const [chosen, setChosen] = useState('')
  const [hidden, setHidden] = useState<Scenario['slot']>('b')
  const [problem, setProblem] = useState('')
  const [tab, setTab] = useState<Scenario['slot']>('a')
  const stored = useLiveQuery(async () => {
    const db = databases[workspace]
    const [scenarios, input, reviews, datasets] = await Promise.all([
      db.scenarios.where('projectId').equals(item.projectId).toArray(),
      db.inputs.get(item.id),
      db.reviews.where('projectId').equals(item.projectId).toArray(),
      db.ghsDatasets.where('projectId').equals(item.projectId).toArray(),
    ])
    return { scenarios: scenarios.filter((s) => s.itemId === item.id), input, reviews, datasets }
  }, [workspace, item.id])

  const revisions = data.of(item.id)
  const issued = revisions.filter((r) => r.status === 'issued')
  const base = issued.find((r) => r.id === chosen) ?? issued.at(-1)
  const input = stored?.input ?? emptyInput(item.id, item.projectId)
  const reviews = useMemo(() => new Map(stored?.reviews.map((r) => [r.substanceId, r])), [stored])
  if (!stored) return <p>{t('common.loading')}</p>

  const scenario = (slot: Scenario['slot']) => stored.scenarios.find((s) => s.slot === slot)
  const version = (revisionId: string) => `v${data.revisions.get(revisionId)?.number ?? '?'}`
  const all: Column[] = [
    ...(base
      ? [{ key: 'current', title: `${t('compare.current')} ${version(base.id)}`, version: version(base.id), ...base }]
      : []),
    ...slots.flatMap((slot) => {
      const s = scenario(slot)
      if (!s) return []
      const from = version(s.baseRevisionId)
      return [{ key: slot, title: `${t(`compare.plan_${slot}`)} (${t('compare.from', { version: from })})`, version: from, basis: s.basis, lines: s.lines }]
    }),
  ]
  // A phone shows two of the three side by side.
  const columns = mobile && all.length > 2 ? all.filter((c) => c.key !== hidden) : all

  const used = new Set(
    all.flatMap((c) => c.lines.flatMap((l) => (l.component.kind === 'substance' ? [l.component.substanceId] : []))),
  )

  const act = async (action: () => Promise<unknown>) => {
    setProblem('')
    try {
      await action()
    } catch (error) {
      const code = error instanceof DraftExists ? 'draftExists' : error instanceof InvalidLines ? 'invalid' : 'failed'
      setProblem(t(`compare.error_${code}`))
    }
  }
  const change = (patch: Partial<EvaluationInput>) => void act(() => saveInput(workspace, { ...input, ...patch }))

  return (
    <div className="grid min-w-0 gap-4 text-sm">
      <Link className="text-muted-foreground flex items-center gap-1" to={`/products/${item.id}`}>
        <ArrowLeft className="size-4" aria-hidden />
        {item.code} {nameOf(item)}
      </Link>
      <h1 className="text-xl font-semibold">{t('compare.title')}</h1>
      {!base ? (
        <p>{t('compare.needIssued')}</p>
      ) : (
        <>
          <div className="flex flex-wrap items-end gap-2">
            <Field className="w-44">
              <FieldLabel>{t('compare.baseVersion')}</FieldLabel>
              <Select value={base.id} onValueChange={setChosen}>
                <SelectTrigger aria-label={t('compare.baseVersion')}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {issued.map((r) => (
                    <SelectItem key={r.id} value={r.id}>
                      v{r.number}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field className="w-44">
              <FieldLabel htmlFor="compare-date">{t('search.asOf')}</FieldLabel>
              <Input id="compare-date" type="date" value={asOf} onChange={(e) => e.target.value && setAsOf(e.target.value)} />
            </Field>
            {slots.map((slot) => (
              <Button key={slot} variant="outline" onClick={() => void act(() => startScenario(workspace, slot, base))}>
                {t(scenario(slot) ? `compare.restart_${slot}` : `compare.start_${slot}`)}
              </Button>
            ))}
          </div>
          {problem && (
            <Alert variant="destructive">
              <AlertDescription>{problem}</AlertDescription>
            </Alert>
          )}
          {stored.scenarios.length > 0 && (
            <Tabs
              // A discarded plan leaves its tab: show the one that is left.
              value={scenario(tab) ? tab : (stored.scenarios[0]?.slot ?? 'a')}
              onValueChange={(v) => setTab(v as Scenario['slot'])}
              className="min-w-0"
            >
              <TabsList>
                {slots.map(
                  (slot) =>
                    scenario(slot) && (
                      <TabsTrigger key={slot} value={slot}>
                        {t(`compare.plan_${slot}`)}
                      </TabsTrigger>
                    ),
                )}
              </TabsList>
              {slots.map((slot) => {
                const s = scenario(slot)
                if (!s) return null
                return (
                  <TabsContent key={slot} value={slot} className="grid min-w-0 gap-3">
                    <LineEditor
                      key={s.id}
                      initial={{ basis: s.basis, lines: s.lines }}
                      itemId={item.id}
                      data={data}
                      persist={(basis, lines) => saveScenario(workspace, s.id, basis, lines)}
                    />
                    <div className="flex flex-wrap gap-2">
                      <Button
                        onClick={() =>
                          void act(async () => {
                            await adoptScenario(workspace, item, s.id)
                            await navigate(`/products/${item.id}`)
                          })
                        }
                      >
                        {t('compare.adopt')}
                      </Button>
                      <AlertDialog>
                        <AlertDialogTrigger asChild>
                          <Button variant="outline">{t('compare.discard')}</Button>
                        </AlertDialogTrigger>
                        <AlertDialogContent>
                          <AlertDialogHeader>
                            <AlertDialogTitle>{t(`compare.discardTitle_${slot}`)}</AlertDialogTitle>
                            <AlertDialogDescription>{t('formulation.deleteHelp')}</AlertDialogDescription>
                          </AlertDialogHeader>
                          <AlertDialogFooter>
                            <AlertDialogCancel>{t('common.cancel')}</AlertDialogCancel>
                            <AlertDialogAction onClick={() => void act(() => discardScenario(workspace, s.id))}>
                              {t('compare.discard')}
                            </AlertDialogAction>
                          </AlertDialogFooter>
                        </AlertDialogContent>
                      </AlertDialog>
                    </div>
                  </TabsContent>
                )
              })}
            </Tabs>
          )}

          <section className="grid gap-2">
            <h2 className="font-medium">{t('compare.inputs')}</h2>
            <Field orientation="horizontal">
              <Checkbox id="complete" checked={input.complete} onCheckedChange={(v) => change({ complete: !!v })} />
              <FieldLabel htmlFor="complete">{t('compare.complete')}</FieldLabel>
            </Field>
            <div className="flex flex-wrap items-end gap-2">
              <Field className="w-52">
                <FieldLabel>{t('compare.state')}</FieldLabel>
                <Select
                  value={input.state || 'none'}
                  onValueChange={(v) => change({ state: v === 'none' ? '' : (v as 'gas' | 'solid_or_liquid') })}
                >
                  <SelectTrigger aria-label={t('compare.state')}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">{t('formulation.blank')}</SelectItem>
                    <SelectItem value="solid_or_liquid">{t('compare.solidOrLiquid')}</SelectItem>
                    <SelectItem value="gas">{t('compare.gas')}</SelectItem>
                  </SelectContent>
                </Select>
              </Field>
              <Field className="w-52">
                <FieldLabel htmlFor="viscosity">{t('compare.viscosity')}</FieldLabel>
                <Input
                  id="viscosity"
                  type="number"
                  min="0"
                  step="any"
                  defaultValue={input.viscosity}
                  onBlur={(e) => change({ viscosity: e.target.value })}
                />
              </Field>
            </div>
            <div className="flex flex-wrap items-end gap-2">
              {factKeys.map((key) => (
                <Field key={key} className="w-60">
                  <FieldLabel>{t(`compare.fact_${key}`)}</FieldLabel>
                  <Select
                    value={input.facts[key] ?? 'unknown'}
                    onValueChange={(v) => change({ facts: { ...input.facts, [key]: v as Answer } })}
                  >
                    <SelectTrigger aria-label={t(`compare.fact_${key}`)}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {(['unknown', 'yes', 'no'] as const).map((a) => (
                        <SelectItem key={a} value={a}>
                          {t(`compare.${a}`)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
              ))}
              <Field className="w-60">
                <FieldLabel htmlFor="fact-source">{t('compare.factSource')}</FieldLabel>
                <Input id="fact-source" defaultValue={input.factSource} onBlur={(e) => change({ factSource: e.target.value })} />
              </Field>
            </div>
          </section>

          <section className="grid gap-2">
            <h2 className="font-medium">{t('compare.reviews')}</h2>
            <ul className="grid max-w-3xl gap-2">
              {[...used].map((substanceId) => {
                const substance = data.substances.get(substanceId)
                return (
                  substance && (
                    <Review
                      key={substanceId}
                      substance={substance}
                      review={reviews.get(substanceId)}
                      datasets={stored.datasets}
                      asOf={asOf}
                    />
                  )
                )
              })}
            </ul>
            <Link className="underline" to="/ghs">
              {t('nav.ghs')}
            </Link>
          </section>

          {mobile && all.length > 2 && (
            <Field className="w-60">
              <FieldLabel>{t('compare.hiddenColumn')}</FieldLabel>
              <Select value={hidden} onValueChange={(v) => setHidden(v as Scenario['slot'])}>
                <SelectTrigger aria-label={t('compare.hiddenColumn')}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="a">{t('compare.plan_b')}</SelectItem>
                  <SelectItem value="b">{t('compare.plan_a')}</SelectItem>
                </SelectContent>
              </Select>
            </Field>
          )}
          <Results columns={columns} context={{ substances: data.substances, reviews, input }} asOf={asOf} revisions={data.revisions} />
        </>
      )}
    </div>
  )
}
