import { nameOf } from '@/lib/names'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { expandedLines, toCompositionInput } from '@/lib/composition/expansion'
import type { Revision } from '@/lib/db/db'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Spinner } from '@/components/ui/spinner'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { classify, engineVersion, evaluateMixture, expand, type ExpandOutcome, type Answer, type ClassifyResult } from '@/lib/engine/client'
import type { LabelMap, MixtureReport, Verdict } from '@/lib/engine/schema'
import { classifyInput, mixtureInput, needsExpansion, type Candidate, type EvaluationContext } from '@/lib/evaluation/input'
import { sha256 } from '@/lib/io/backup'

export interface Column extends Candidate {
  key: string
  title: string
  version: string
}

interface Evaluated {
  classification: Answer<ClassifyResult> | null
  mixture: Answer<MixtureReport> | null
  labels: LabelMap
}

const blocked = (column: Column) => needsExpansion(column) || column.lines.length === 0

/** The answer for the newest input only: a later edit makes an earlier answer stale. */
function useEvaluations(columns: Column[], context: EvaluationContext, asOf: string, ruleBook: 'jis' | 'clp') {
  const requests = columns.map((column) => ({
    key: column.key,
    skip: blocked(column),
    classify: blocked(column) ? null : classifyInput(column.key, column, context),
    mixture: blocked(column) ? null : mixtureInput(column.key, column, context, asOf, ''),
  }))
  const signature = JSON.stringify({ requests, asOf, ruleBook })
  const [answer, setAnswer] = useState<{ signature: string; results: Record<string, Evaluated> } | null>(null)

  useEffect(() => {
    let current = true
    const { requests: wanted } = JSON.parse(signature) as { requests: typeof requests }
    const evaluate = async (request: (typeof requests)[number]): Promise<[string, Evaluated]> => {
      if (request.skip) return [request.key, { classification: null, mixture: null, labels: {} }]
      const hash = await sha256(new TextEncoder().encode(JSON.stringify(request.mixture)).buffer)
      const sources = request.mixture!.sources
      const mixture = { ...request.mixture!, sources: { composition: { ...sources.composition, sha256: hash } } }
      // Two separate judgments: a failure of one does not hide the other.
      const [classification, regulation] = await Promise.all([
        classify(request.classify, ruleBook).catch(() => null),
        evaluateMixture(mixture, asOf).catch(() => null),
      ])
      return [
        request.key,
        { classification, mixture: regulation?.answer ?? null, labels: regulation?.labels ?? {} },
      ]
    }
    void Promise.all(wanted.map(evaluate)).then((entries) => {
      if (current) setAnswer({ signature, results: Object.fromEntries(entries) })
    })
    return () => {
      current = false
    }
  }, [signature, asOf, ruleBook])

  return answer?.signature === signature ? answer.results : null
}

type Expanded = Column & { pending?: boolean; refused?: string; unknown?: boolean }

/** Columns holding materials, replaced by the engine's totals per substance. */
function useExpanded(columns: Column[], context: EvaluationContext, revisions: Map<string, Revision>): Expanded[] {
  const casOf = new Map([...context.substances.values()].map((s) => [s.id, s.cas]))
  const inputs = columns.map((c) =>
    needsExpansion(c) ? toCompositionInput({ id: c.key, basis: c.basis, lines: c.lines }, revisions, casOf) : null,
  )
  const signature = JSON.stringify(inputs)
  const [answer, setAnswer] = useState<{ signature: string; outcomes: (ExpandOutcome | null)[] } | null>(null)

  useEffect(() => {
    let current = true
    const wanted = JSON.parse(signature) as typeof inputs
    void Promise.all(
      wanted.map((input) => (input ? expand(input).catch((e: unknown) => ({ ok: false as const, message: String(e) })) : null)),
    ).then((outcomes) => {
      if (current) setAnswer({ signature, outcomes })
    })
    return () => {
      current = false
    }
  }, [signature])

  const idOf = new Map([...context.substances.values()].map((s) => [s.cas, s.id]))
  return columns.map((column, i) => {
    if (!inputs[i]) return column
    const outcome = answer?.signature === signature ? answer.outcomes[i] : null
    if (!outcome) return { ...column, pending: true }
    if (!outcome.ok) return { ...column, refused: outcome.message }
    return { ...column, lines: expandedLines(outcome.expansion, idOf), unknown: Boolean(outcome.expansion.unknown) }
  })
}

export function Results({ columns: entered, context, asOf, revisions }: { columns: Column[]; context: EvaluationContext; asOf: string; revisions: Map<string, Revision> }) {
  const columns = useExpanded(entered, context, revisions)
  const { t, i18n } = useTranslation()
  const [ruleBook, setRuleBook] = useState<'jis' | 'clp'>('jis')
  const results = useEvaluations(columns, context, asOf, ruleBook)
  const language = i18n.language as 'en' | 'ja' | 'zh-CN'

  const verdictText = (verdict: Verdict) => {
    if (verdict.state === 'classified') return t('compare.category', { category: verdict.category })
    if (verdict.state === 'not_classified') return t('compare.notClassified')
    const range = verdict.at_lower || verdict.at_upper ? ` (${verdict.at_lower ?? '–'} / ${verdict.at_upper ?? '–'})` : ''
    return `${t('compare.undetermined')}: ${t(`compare.reason_${verdict.reason}`)}${range}`
  }

  const header = (
    <TableHeader>
      <TableRow>
        <TableHead>{t('compare.item')}</TableHead>
        {columns.map((c) => (
          <TableHead key={c.key}>{c.title}</TableHead>
        ))}
      </TableRow>
    </TableHeader>
  )

  const unavailable = (column: Expanded) =>
    column.refused
      ? `${t('formulation.totalsRefused')} ${column.refused}`
      : column.lines.length === 0
        ? t('compare.empty')
        : null

  const reports = columns.map((c) => results?.[c.key])
  const endpoints = reports.flatMap((r) => (r?.classification?.ok ? [r.classification.value] : []))[0]
  const members = new Set([...context.reviews.values()].flatMap((r) => r.groups))
  const assessments = reports.map((r) => (r?.mixture?.ok ? r.mixture.value.assessments : null))
  const rules = (assessments.find(Boolean) ?? []).filter((a) => a.rule.target.id && members.has(a.rule.target.id))
  const labels = Object.assign({}, ...reports.map((r) => r?.labels ?? {})) as LabelMap

  return (
    <div className="grid min-w-0 gap-4">
      {columns.map((column) =>
        unavailable(column) ? (
          <Alert key={column.key}>
            <AlertDescription>
              {column.title}: {unavailable(column)}
            </AlertDescription>
          </Alert>
        ) : null,
      )}
      {columns.some((c) => c.unknown) && <p className="text-muted-foreground">{t('formulation.unknownNote')}</p>}
      {(!results || columns.some((c) => c.pending)) && <Spinner aria-label={t('common.loading')} />}
      {results &&
        columns.map((column) => {
          const { classification, mixture } = results[column.key]!
          if (blocked(column) || (classification?.ok && mixture?.ok)) return null
          const message = [classification, mixture].map((a) => (a && !a.ok ? a.message : '')).join(' ')
          return (
            <Alert key={column.key} variant="destructive">
              <AlertDescription className="break-all">
                {column.title}: {t('formulation.totalsFailed')} {message}
              </AlertDescription>
            </Alert>
          )
        })}

      <section className="grid min-w-0 gap-2" data-testid="ghs-results">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="font-medium">{t('compare.ghsTitle')}</h2>
          <Select value={ruleBook} onValueChange={(v) => setRuleBook(v as 'jis' | 'clp')}>
            <SelectTrigger aria-label={t('compare.ruleBook')} className="w-44">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="jis">JIS Z 7252:2019</SelectItem>
              <SelectItem value="clp">EU CLP</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <p className="text-muted-foreground">{t('compare.ghsNote')}</p>
        {endpoints && (
          <div className="min-w-0 rounded-lg border">
            <Table>
              {header}
              <TableBody>
                {endpoints.report.outcomes.map((outcome) => {
                  const cells = reports.map((r) =>
                    r?.classification?.ok
                      ? r.classification.value.report.outcomes.find((o) => o.endpoint === outcome.endpoint)
                      : undefined,
                  )
                  const texts = cells.map((o) => (o ? verdictText(o.verdict) : '—'))
                  return (
                    <TableRow key={outcome.endpoint}>
                      <TableCell className="whitespace-normal">
                        {endpoints.names[language]?.[outcome.endpoint] ?? outcome.endpoint}
                      </TableCell>
                      {cells.map((cell, i) => (
                        <TableCell key={columns[i]!.key} className="align-top whitespace-normal">
                          <div>{texts[i]}</div>
                          {i > 0 && cell && cells[0] && texts[i] !== texts[0] && (
                            <Badge variant="outline">{t('compare.changed')}</Badge>
                          )}
                          {cell && (
                            <details className="text-muted-foreground text-xs">
                              <summary className="cursor-pointer">{t('compare.evidence')}</summary>
                              <p>{cell.rule}</p>
                              {cell.cutoffs.map((c) => (
                                <p key={c}>{c}</p>
                              ))}
                              {cell.verdict.detail && <p>{cell.verdict.detail}</p>}
                              {cell.contributions.map((c) => {
                                const line = columns[i]!.lines.find((l) => l.id === c.component_id)
                                const substance =
                                  line?.component.kind === 'substance'
                                    ? context.substances.get(line.component.substanceId)
                                    : undefined
                                return (
                                  <p key={c.component_id + c.category}>
                                    {substance ? nameOf(substance) : t('formulation.unknownPart')}: {c.category}
                                  </p>
                                )
                              })}
                            </details>
                          )}
                        </TableCell>
                      ))}
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          </div>
        )}
        {endpoints && (
          <p className="text-muted-foreground break-words">
            {t('compare.requiresTesting')}: {endpoints.report.requires_testing.join(', ')}. {t('compare.notEvaluated')}:{' '}
            {endpoints.report.not_evaluated.join(', ')}
          </p>
        )}
      </section>

      <section className="grid min-w-0 gap-2" data-testid="law-results">
        <h2 className="font-medium">{t('compare.lawTitle')}</h2>
        {rules.length === 0 ? (
          <p>{t('compare.noMembers')}</p>
        ) : (
          <div className="min-w-0 rounded-lg border">
            <Table>
              {header}
              <TableBody>
                {rules.map((rule) => (
                  <TableRow key={rule.rule_id}>
                    <TableCell className="min-w-48 whitespace-normal">
                      {rule.rule.title} ({rule.rule.target.id?.replace('jp-prtr:appendix-', '').replace(':', '-')}) ≥{' '}
                      {rule.threshold.value} %
                    </TableCell>
                    {assessments.map((list, i) => {
                      const cell = list?.find((a) => a.rule_id === rule.rule_id)
                      return (
                        <TableCell key={columns[i]!.key} className="align-top whitespace-normal">
                          {cell ? (
                            <>
                              <div>{labels[cell.status]?.[language] ?? cell.status}</div>
                              <div className="tabular-nums">
                                {cell.total.min}–{cell.total.max} %
                              </div>
                              <details className="text-muted-foreground text-xs">
                                <summary className="cursor-pointer">{t('compare.evidence')}</summary>
                                {cell.reasons.map((reason) => (
                                  <p key={reason} className="break-all">
                                    {reason}
                                  </p>
                                ))}
                              </details>
                            </>
                          ) : (
                            '—'
                          )}
                        </TableCell>
                      )
                    })}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
        {assessments.find(Boolean) && (
          <p className="text-muted-foreground">
            {t('compare.otherRules', { count: assessments.find(Boolean)!.length - rules.length })}
          </p>
        )}
        <p className="text-muted-foreground break-all">
          {t('compare.versions', {
            engine: engineVersion,
            rules: reports.flatMap((r) => (r?.mixture?.ok ? [r.mixture.value.ruleset_id] : []))[0] ?? '—',
            date: asOf,
          })}
        </p>
      </section>
    </div>
  )
}
