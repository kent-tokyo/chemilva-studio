import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useStudio } from '@/app/context'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Choice, Text } from '@/features/sds/fields'
import { databases } from '@/lib/db/db'
import { tradeCall } from '@/lib/engine/client'
import {
  roadCategories,
  roadSchema,
  sectionCheckSchema,
  segregationSchema,
  unRowsSchema,
  type RoadReport,
  type SectionCheck,
  type Segregation,
  type UnRow,
  type UnRows as UnAnswer,
} from '@/lib/trade/schema'
import { Keep, SavedList } from './Saved'
import { RoadView, SectionCheckView, SegregationView, Sources, UnRows } from './views'

export function TransportPage() {
  const { t } = useTranslation()
  const { active } = useStudio()
  return (
    <div className="grid min-w-0 gap-4 text-sm">
      <h1 className="text-xl font-semibold">{t('nav.transport')}</h1>
      <Alert>
        <AlertDescription>{t('trade.transportScope')}</AlertDescription>
      </Alert>
      {/* Radix drops the hidden tab, so switching country leaves no earlier answer. */}
      <Tabs defaultValue="us" key={active?.id ?? ''}>
        <TabsList>
          <TabsTrigger value="us">{t('trade.us')}</TabsTrigger>
          <TabsTrigger value="jp">{t('trade.jp')}</TabsTrigger>
        </TabsList>
        <TabsContent value="us" className="grid gap-4">
          <UnSearch />
          <SectionSds />
          <SavedList kinds={['us49', 'sds14']} />
        </TabsContent>
        <TabsContent value="jp" className="grid gap-4">
          <Road />
          <SavedList kinds={['road']} />
        </TabsContent>
      </Tabs>
    </div>
  )
}

async function ask<T>(request: Parameters<typeof tradeCall>[0], parse: (raw: unknown) => T): Promise<T> {
  const answer = await tradeCall(request)
  if (!answer.ok) throw new Error(answer.message)
  return parse(answer.value)
}

const message = (error: unknown) => (error instanceof Error ? error.message : String(error))

function Problem({ text }: { text: string }) {
  return text ? (
    <Alert variant="destructive">
      <AlertDescription className="break-all">{text}</AlertDescription>
    </Alert>
  ) : null
}

/** UN number or name lookup, and a loading list checked for segregation. */
function UnSearch() {
  const { t } = useTranslation()
  const [query, setQuery] = useState('')
  const [found, setFound] = useState<UnAnswer | null>(null)
  const [load, setLoad] = useState<{ number: string; group: string; row: UnRow }[]>([])
  const [report, setReport] = useState<Segregation | null>(null)
  const [problem, setProblem] = useState('')

  const search = async () => {
    setProblem('')
    setFound(null)
    const value = query.trim()
    const request = /^(UN|NA|ID)?\s*\d{4}$/i.test(value)
      ? { op: 'lookup', number: `${/^\d/.test(value) ? 'UN' : ''}${value.replace(/\s/g, '').toUpperCase()}` }
      : { op: 'search', name: value }
    try {
      setFound(await ask({ type: 'us49', request: JSON.stringify(request) }, (raw) => unRowsSchema.parse(raw)))
    } catch (error) {
      setProblem(message(error))
    }
  }

  const check = async () => {
    setProblem('')
    const packages = load.map((p, i) => ({ id: `${i + 1}:${p.number}`, number: p.number, packing_group: p.group || undefined }))
    try {
      setReport(
        await ask({ type: 'us49', request: JSON.stringify({ op: 'segregation', mode: 'highway', packages }) }, (raw) => segregationSchema.parse(raw)),
      )
    } catch (error) {
      setProblem(message(error))
    }
  }

  const change = (next: typeof load) => {
    setLoad(next)
    setReport(null)
  }

  return (
    <section className="grid min-w-0 gap-3" aria-label={t('trade.unSearch')}>
      <h2 className="text-base font-semibold">{t('trade.unSearch')}</h2>
      <form
        className="grid max-w-md gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          if (query.trim()) void search()
        }}
      >
        <Text id="un-query" label={t('trade.unQuery')} value={query} onChange={setQuery} />
        <Button type="submit" className="justify-self-start" disabled={!query.trim()}>
          {t('trade.search')}
        </Button>
      </form>
      <Problem text={problem} />
      {found && (
        <>
          <UnRows rows={found.result.entries} />
          <div className="flex flex-wrap gap-2">
            {found.result.entries
              .filter((r) => r.number && !r.forbidden)
              .slice(0, 6)
              .map((r, i) => (
                <Button
                  key={i}
                  variant="outline"
                  size="sm"
                  onClick={() => change([...load, { number: r.number, group: r.packing_group, row: r }])}
                >
                  {t('trade.addToLoad', { number: r.number, group: r.packing_group })}
                </Button>
              ))}
          </div>
          <p className="text-muted-foreground">{found.limitation}</p>
          <Sources sources={found.sources} />
        </>
      )}
      {load.length > 0 && (
        <div className="grid gap-2" role="group" aria-label={t('trade.loadList')}>
          <h3 className="font-medium">{t('trade.loadList')}</h3>
          <ul>
            {load.map((p, i) => (
              <li key={i} className="flex flex-wrap items-center gap-2">
                {i + 1}. {p.number} {p.row.name} {p.group}
                <Button variant="ghost" size="sm" onClick={() => change(load.filter((_, j) => j !== i))}>
                  {t('trade.remove')}
                </Button>
              </li>
            ))}
          </ul>
          <Button className="justify-self-start" disabled={load.length < 2} onClick={() => void check()}>
            {t('trade.checkLoad')}
          </Button>
          {load.length < 2 && <p className="text-muted-foreground">{t('trade.needTwo')}</p>}
        </div>
      )}
      {report && (
        <>
          <SegregationView report={report} />
          <Keep
            kind="us49"
            title={load.map((p) => p.number).join(' + ')}
            input={{ packages: load.map((p) => ({ number: p.number, group: p.group })) }}
            output={{ lookups: load.map((p) => p.row), segregation: report }}
          />
        </>
      )}
    </section>
  )
}

/** Section 14 of a saved SDS version against the US table. */
function SectionSds() {
  const { t } = useTranslation()
  const { workspace, active } = useStudio()
  const versions = useLiveQuery(async () => {
    const db = databases[workspace]
    const id = active?.id ?? ''
    const [records, revisions] = await Promise.all([
      db.sds.where('projectId').equals(id).toArray(),
      db.sdsRevisions.where('projectId').equals(id).toArray(),
    ])
    return revisions.map((r) => ({
      id: r.id,
      document: r.document,
      label: `${records.find((s) => s.id === r.sdsId)?.title ?? ''} · v${r.number} · ${t(r.status === 'issued' ? 'labels.issued' : 'labels.draft')}`,
    }))
  }, [workspace, active?.id, t])
  const [chosen, setChosen] = useState('')
  const [result, setResult] = useState<{ id: string; check: SectionCheck } | null>(null)
  const [problem, setProblem] = useState('')
  const version = versions?.find((v) => v.id === chosen)

  const run = async () => {
    if (!version) return
    setProblem('')
    setResult(null)
    try {
      const check = await ask({ type: 'us49Sds', document: JSON.stringify(version.document) }, (raw) => sectionCheckSchema.parse(raw))
      setResult({ id: version.id, check })
    } catch (error) {
      setProblem(message(error))
    }
  }

  return (
    <section className="grid min-w-0 gap-3" aria-label={t('trade.sectionTitle')}>
      <h2 className="text-base font-semibold">{t('trade.sectionTitle')}</h2>
      {versions?.length === 0 ? (
        <p>{t('trade.noSds')}</p>
      ) : (
        <div className="grid max-w-md gap-2">
          <Choice
            id="section-sds"
            label={t('labels.sdsVersion')}
            value={chosen}
            onChange={(id) => {
              setChosen(id)
              setResult(null)
            }}
            options={(versions ?? []).map((v) => [v.id, v.label])}
          />
          <Button className="justify-self-start" disabled={!version} onClick={() => void run()}>
            {t('trade.checkSection')}
          </Button>
        </div>
      )}
      <Problem text={problem} />
      {result && version && result.id === chosen && (
        <>
          <SectionCheckView check={result.check} />
          <Keep
            kind="sds14"
            title={version.label}
            input={{ sdsRevisionId: version.id, transport: (version.document.details as { transport?: unknown } | undefined)?.transport ?? null }}
            output={result.check}
          />
        </>
      )}
    </section>
  )
}

interface LoadItem {
  id: number
  category: string
  quantity: string
  unit: 'l' | 'kg'
  waterSoluble: string
}

const blankItem = (id: number): LoadItem => ({ id, category: 'unknown', quantity: '', unit: 'l', waterSoluble: 'unknown' })

/** A road load of Fire Service Act dangerous goods. */
function Road() {
  const { t } = useTranslation()
  const [items, setItems] = useState<LoadItem[]>([blankItem(1)])
  const [result, setResult] = useState<{ report: RoadReport; input: unknown } | null>(null)
  const [problem, setProblem] = useState('')
  const [incomplete, setIncomplete] = useState(false)

  const change = (next: LoadItem[]) => {
    setItems(next)
    setResult(null)
    setIncomplete(false)
  }
  const edit = (id: number, patch: Partial<LoadItem>) => change(items.map((i) => (i.id === id ? { ...i, ...patch } : i)))

  const run = async () => {
    setProblem('')
    setResult(null)
    // A quantity is never taken as zero.
    const missing = items.some((i) => !/^\d+(\.\d+)?$/.test(i.quantity.trim()))
    setIncomplete(missing)
    if (missing) return
    const load = {
      id: 'load',
      items: items.map((i, n) => ({
        id: String(n + 1),
        category: i.category === 'unknown' ? undefined : i.category,
        quantity: i.quantity.trim(),
        unit: i.unit,
        water_soluble: i.waterSoluble === 'unknown' ? undefined : i.waterSoluble === 'yes',
      })),
    }
    try {
      setResult({ report: await ask({ type: 'road', load: JSON.stringify(load) }, (raw) => roadSchema.parse(raw)), input: load })
    } catch (error) {
      setProblem(message(error))
    }
  }

  return (
    <section className="grid min-w-0 gap-3" aria-label={t('trade.roadTitle')}>
      <h2 className="text-base font-semibold">{t('trade.roadTitle')}</h2>
      {items.map((item, n) => (
        <div key={item.id} role="group" aria-label={t('trade.goods', { number: n + 1 })} className="grid gap-2 rounded-lg border p-3 sm:grid-cols-2 lg:grid-cols-5">
          <Choice
            id={`category-${item.id}`}
            label={t('trade.categoryLabel')}
            value={item.category}
            onChange={(category) => edit(item.id, { category })}
            options={[['unknown', t('trade.unknown')], ...roadCategories.map((c): [string, string] => [c, t(`trade.category.${c}`)])]}
          />
          <Text id={`quantity-${item.id}`} label={t('trade.quantity')} value={item.quantity} onChange={(quantity) => edit(item.id, { quantity })} />
          <Choice
            id={`unit-${item.id}`}
            label={t('trade.unit')}
            value={item.unit}
            onChange={(unit) => edit(item.id, { unit: unit as 'l' | 'kg' })}
            options={[
              ['l', 'L'],
              ['kg', 'kg'],
            ]}
          />
          <Choice
            id={`water-${item.id}`}
            label={t('trade.waterSoluble')}
            value={item.waterSoluble}
            onChange={(waterSoluble) => edit(item.id, { waterSoluble })}
            options={[
              ['unknown', t('trade.unknown')],
              ['yes', t('trade.yes')],
              ['no', t('trade.no')],
            ]}
          />
          <Button variant="ghost" className="self-end justify-self-start" disabled={items.length === 1} onClick={() => change(items.filter((i) => i !== item))}>
            {t('trade.remove')}
          </Button>
        </div>
      ))}
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" onClick={() => change([...items, blankItem(Math.max(...items.map((i) => i.id)) + 1)])}>
          {t('trade.addGoods')}
        </Button>
        <Button onClick={() => void run()}>{t('trade.checkRoad')}</Button>
      </div>
      {incomplete && <p className="text-destructive">{t('trade.needQuantity')}</p>}
      <Problem text={problem} />
      {result && (
        <>
          <RoadView report={result.report} />
          <Keep kind="road" title={t('trade.goodsCount', { count: items.length })} input={result.input} output={result.report} />
        </>
      )}
    </section>
  )
}
