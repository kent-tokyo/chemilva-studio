import { useLiveQuery } from 'dexie-react-hooks'
import { Download, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { useStudio } from '@/app/context'
import { DataTable, type Column } from '@/components/shared/DataTable'
import { NeedProject } from '@/components/shared/NeedProject'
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
import { Field, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { useLabel } from '@/features/regulations/useLaws'
import { Choice, Text } from '@/features/sds/fields'
import { toCompositionInput } from '@/lib/composition/expansion'
import { databases, type CustomerList } from '@/lib/db/db'
import { loadProducts, saveCustomerList } from '@/lib/db/impact'
import { engineVersion, expand, listLaws, screen } from '@/lib/engine/client'
import type { LabelMap } from '@/lib/engine/schema'
import { hasUnknown, latestLists, ruleFields, rulesFrom, ruleHits, type RuleField, type RuleHit } from '@/lib/impact/model'
import { toCsv } from '@/lib/io/csv'
import { download } from '@/lib/io/download'
import { columnLetter } from '@/lib/io/batch'
import { readFile, TableError, type Sheet } from '@/lib/io/spreadsheet'
import { isValidCas } from '@/lib/received/extract'

const today = () => new Date().toLocaleDateString('sv-SE')

interface ResultRow extends RuleHit {
  code: string
  name: string
  version: number
  /** The engine's total in the product, or '' where it cannot give one. */
  total: string
  /** The part of the product that could hold anything, or ''. */
  unknown: string
}

interface Check {
  rows: ResultRow[]
  /** Products with a part that cannot be matched, so that a missing row proves nothing. */
  unchecked: { itemId: string; code: string; name: string }[]
}

const spanText = ({ min, max }: { min: string; max: string }) => `${min === max ? min : `${min}–${max}`} %`

export function CustomerListsPage() {
  const { t } = useTranslation()
  const { workspace, active } = useStudio()
  const lists = useLiveQuery(
    () => databases[workspace].customerLists.where('projectId').equals(active?.id ?? '').sortBy('importedAt'),
    [workspace, active?.id],
  )
  return (
    <div className="grid min-w-0 gap-4 text-sm">
      <h1 className="text-xl font-semibold">{t('nav.customerLists')}</h1>
      {!active ? (
        <NeedProject />
      ) : (
        <>
          <Import projectId={active.id} />
          <Lists lists={lists ?? []} />
          <Results projectId={active.id} lists={lists ?? []} />
        </>
      )}
    </div>
  )
}

function Import({ projectId }: { projectId: string }) {
  const { t } = useTranslation()
  const { workspace } = useStudio()
  const [customer, setCustomer] = useState('')
  const [name, setName] = useState('')
  const [sheet, setSheet] = useState<Sheet | null>(null)
  const [mapping, setMapping] = useState<Record<RuleField, string>>(() => emptyMapping())
  const [error, setError] = useState('')

  const header = sheet?.rows[0] ?? []
  const parsed = useMemo(
    () => (sheet && mapping.cas && mapping.type ? rulesFrom(sheet.rows.slice(1), mapping, sheet.firstRow + 1, isValidCas) : null),
    [sheet, mapping],
  )

  const open = async (file: File | undefined) => {
    setError('')
    setSheet(null)
    setMapping(emptyMapping())
    if (!file) return
    try {
      const first = (await readFile(file))[0]!
      setSheet(first)
      setMapping(guess(first.rows[0] ?? []))
      setName((n) => n || file.name)
    } catch (e) {
      setError(e instanceof TableError ? t(`tableErrors.${e.code}`) : t('formulation.failed'))
    }
  }

  const save = async () => {
    if (!parsed || parsed.problems.length || !customer.trim()) return
    try {
      await saveCustomerList(workspace, projectId, customer.trim(), name.trim(), parsed.rules)
      setSheet(null)
      setName('')
    } catch {
      setError(t('formulation.failed'))
    }
  }

  const columnOptions: [string, string][] = [
    ['none', t('impact.noColumn')],
    ...header.map((h, i): [string, string] => [String(i), `${columnLetter(i)}: ${h}`]),
  ]

  return (
    <section className="grid max-w-3xl gap-3 rounded-lg border p-3" aria-label={t('impact.importList')}>
      <h2 className="text-base font-semibold">{t('impact.importList')}</h2>
      <Text id="customer" label={t('impact.customer')} value={customer} onChange={setCustomer} />
      <Text id="list-name" label={t('impact.listName')} value={name} onChange={setName} />
      <Field>
        <FieldLabel htmlFor="list-file">{t('impact.listFile')}</FieldLabel>
        <Input id="list-file" type="file" accept=".xlsx,.csv,.tsv" onChange={(e) => void open(e.target.files?.[0])} />
      </Field>
      <p className="text-muted-foreground">{t('impact.listHelp')}</p>
      {sheet && (
        <div className="grid gap-3 sm:grid-cols-2">
          {ruleFields.map((field) => (
            <Choice
              key={field}
              id={`column-${field}`}
              label={t(`impact.field.${field}`)}
              value={mapping[field] || 'none'}
              onChange={(v) => setMapping((m) => ({ ...m, [field]: v === 'none' ? '' : v }))}
              options={columnOptions}
            />
          ))}
        </div>
      )}
      {parsed && (
        <>
          <p>{t('impact.readRules', { count: parsed.rules.length, problems: parsed.problems.length })}</p>
          <ul className="text-destructive">
            {parsed.problems.slice(0, 20).map((p) => (
              <li key={p.line}>{t('impact.line', { line: p.line, problem: t(`impact.problem.${p.problem}`) })}</li>
            ))}
          </ul>
        </>
      )}
      {error && <p className="text-destructive">{error}</p>}
      <Button
        className="justify-self-start"
        disabled={!parsed || parsed.problems.length > 0 || parsed.rules.length === 0 || !customer.trim() || !name.trim()}
        onClick={() => void save()}
      >
        {t('impact.saveList')}
      </Button>
    </section>
  )
}

const emptyMapping = (): Record<RuleField, string> => ({ cas: '', type: '', threshold: '', unit: '', from: '', until: '', note: '' })

function guess(header: string[]): Record<RuleField, string> {
  const names: Record<RuleField, RegExp> = {
    cas: /cas/i,
    type: /type|区分|种类|類/i,
    threshold: /threshold|閾値|阈值/i,
    unit: /unit|単位|单位/i,
    from: /from|開始|开始/i,
    until: /until|終了|结束/i,
    note: /note|備考|备注/i,
  }
  const mapping = emptyMapping()
  for (const field of ruleFields) {
    const i = header.findIndex((h) => names[field].test(h))
    if (i >= 0) mapping[field] = String(i)
  }
  return mapping
}

function Lists({ lists }: { lists: CustomerList[] }) {
  const { t } = useTranslation()
  const { workspace } = useStudio()
  if (lists.length === 0) return null
  return (
    <ul className="grid gap-1">
      {lists.map((list) => (
        <li key={list.id} className="flex flex-wrap items-center gap-2">
          <span>
            {list.customer} · {list.name} · {t('impact.ruleCount', { count: list.rules.length })} · {list.importedAt.slice(0, 10)}
          </span>
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button variant="ghost" size="icon" aria-label={t('impact.deleteList', { name: list.name })}>
                <Trash2 aria-hidden />
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>{t('impact.deleteList', { name: list.name })}</AlertDialogTitle>
                <AlertDialogDescription>{t('impact.deleteText')}</AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>{t('common.cancel')}</AlertDialogCancel>
                <AlertDialogAction onClick={() => void databases[workspace].customerLists.delete(list.id)}>
                  {t('impact.delete')}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </li>
      ))}
    </ul>
  )
}

/** One customer at a time, so that nothing of another customer's can appear. */
function Results({ projectId, lists }: { projectId: string; lists: CustomerList[] }) {
  const { t } = useTranslation()
  const { workspace } = useStudio()
  const [customer, setCustomer] = useState('')
  const [asOf, setAsOf] = useState(today)
  const customers = [...new Set(lists.map((l) => l.customer))].sort()
  const chosen = customers.includes(customer) ? customer : ''

  const check = useLiveQuery(async (): Promise<Check> => {
    const { things, revisions, substances } = await loadProducts(workspace, projectId)
    const rules = latestLists(lists.filter((l) => l.customer === chosen)).flatMap((l) => l.rules)
    if (!chosen) return { rows: [], unchecked: [] }
    const byId = new Map(revisions.map((r) => [r.id, r]))
    const casOf = new Map(substances.map((s) => [s.id, s.cas]))
    const products = await Promise.all(
      things
        .filter((x) => x.item.kind === 'product')
        .map(async ({ item, revision, leaves }) => {
          const answer = await expand(toCompositionInput(revision, byId, casOf)).catch(() => null)
          return { itemId: item.id, item, revision, leaves, totals: answer?.ok ? answer.expansion : null }
        }),
    )
    const of = new Map(products.map((p) => [p.itemId, p]))
    const rows = ruleHits(rules, asOf, products).map((hit): ResultRow => {
      const { item, revision, totals } = of.get(hit.itemId)!
      const found = totals?.substances.find((s) => s.cas === hit.cas)?.total
      return {
        ...hit,
        code: item.code,
        name: item.name,
        version: revision.number,
        total: found ? spanText(found) : '',
        unknown: totals && hasUnknown(totals) ? spanText(totals.unknown!.total) : '',
      }
    })
    const unchecked = products
      .filter((p) => !p.totals || hasUnknown(p.totals) || p.leaves.some((l) => !l.cas))
      .map(({ item }) => ({ itemId: item.id, code: item.code, name: item.name }))
    return { rows, unchecked }
  }, [workspace, projectId, chosen, asOf, lists])
  const rows = check?.rows

  const legal = useLegal([...new Set((rows ?? []).map((r) => r.cas))], asOf)
  const label = useLabel(legal.labels)
  const legalOf = (cas: string) => (legal.laws[cas] ? legal.laws[cas].map(label).join(' / ') || t('impact.notListed') : '…')

  const columns: Column<ResultRow>[] = [
    {
      id: 'name',
      label: t('impact.item'),
      fixed: true,
      value: (r) => `${r.code} ${r.name}`,
      cell: (r) => (
        <Link className="underline" to={`/products/${r.itemId}`}>
          {r.code} {r.name}
        </Link>
      ),
    },
    { id: 'cas', label: 'CAS', value: (r) => r.cas },
    {
      id: 'rule',
      label: t('impact.customerResult'),
      value: (r) =>
        [
          t(`impact.outcome.${r.outcome}`),
          r.reason && t(`impact.reason.${r.reason}`),
          r.threshold && `(${t('impact.field.threshold')} ${r.threshold}${r.bound ? `, ${t(`impact.bound.${r.bound}`)}` : ''})`,
        ]
          .filter(Boolean)
          .join(' '),
      className: 'whitespace-normal',
    },
    { id: 'total', label: t('impact.total'), value: (r) => r.total },
    { id: 'unknown', label: t('impact.unknownPart'), value: (r) => r.unknown },
    { id: 'version', label: t('impact.version'), value: (r) => `v${r.version}` },
    { id: 'legal', label: t('impact.legalResult'), value: (r) => legalOf(r.cas), className: 'whitespace-normal' },
    { id: 'route', label: t('impact.route'), value: (r) => r.routes.join(' / '), className: 'whitespace-normal max-sm:hidden' },
  ]

  const exportCsv = () =>
    download(
      toCsv([
        [t('impact.customer'), t('impact.asOf'), t('impact.engine'), ...columns.map((c) => c.label)],
        ...(rows ?? []).map((r) => [chosen, asOf, engineVersion, ...columns.map((c) => c.value(r))]),
        // A product that could not be checked must not look clear in the file either.
        ...(check?.unchecked ?? []).map((p) => [chosen, asOf, engineVersion, `${p.code} ${p.name}`, '', t('impact.uncheckedRow')]),
      ]),
      'text/csv',
      'customer-rules.csv',
    )

  if (lists.length === 0) return null
  return (
    <section className="grid min-w-0 gap-3" aria-label={t('impact.results')}>
      <h2 className="text-base font-semibold">{t('impact.results')}</h2>
      <div className="grid max-w-xl gap-3 sm:grid-cols-2">
        <Choice id="result-customer" label={t('impact.customer')} value={chosen} onChange={setCustomer} options={customers.map((c) => [c, c])} />
        <Text id="result-date" type="date" label={t('impact.asOf')} value={asOf} onChange={setAsOf} />
      </div>
      {chosen && (
        <>
          <Button variant="outline" className="justify-self-start" onClick={exportCsv}>
            <Download aria-hidden />
            {t('impact.csv')}
          </Button>
          {check && check.unchecked.length > 0 && (
            <div className="rounded-lg border p-3" data-testid="unchecked">
              <p>{t('impact.unchecked', { count: check.unchecked.length })}</p>
              <ul className="flex flex-wrap gap-x-3">
                {check.unchecked.map((p) => (
                  <li key={p.itemId}>
                    <Link className="underline" to={`/products/${p.itemId}`}>
                      {p.code} {p.name}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <DataTable data={rows ?? []} columns={columns} rowId={(r) => `${r.itemId}:${r.cas}:${r.outcome}:${r.threshold}:${r.bound ?? ''}`} rowName={(r) => r.code} />
        </>
      )}
    </section>
  )
}

/** What the bundled regulation lists say about each CAS number, apart from the customer's rules. */
function useLegal(cas: string[], asOf: string) {
  const [state, setState] = useState<{ key: string; laws: Record<string, string[]>; labels: LabelMap }>({ key: '', laws: {}, labels: {} })
  const key = `${asOf} ${[...cas].sort().join()}`
  useEffect(() => {
    if (cas.length === 0) return
    let current = true
    void (async () => {
      const { laws, labels } = await listLaws()
      const found = await screen(cas.map((c) => ({ key: c, query: { cas: c } })), laws, asOf)
      if (!current) return
      const listed = found.outcomes.map((o) => [o.key, o.ok ? o.results.filter((r) => r.matches.length).map((r) => r.law) : []])
      setState({ key, laws: Object.fromEntries(listed), labels: { ...labels, ...found.labels } })
    })().catch(() => undefined)
    return () => {
      current = false
    }
  }, [key]) // eslint-disable-line react-hooks/exhaustive-deps
  return state.key === key ? state : { laws: {} as Record<string, string[]>, labels: {} }
}
