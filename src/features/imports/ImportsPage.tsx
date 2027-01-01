import { Download } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { DataTable, type Column } from '@/components/shared/DataTable'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Field, FieldError, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Progress } from '@/components/ui/progress'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Textarea } from '@/components/ui/textarea'
import { LawPicker } from '@/features/regulations/LawPicker'
import { CategoryBadge, LawResults } from '@/features/regulations/LawResults'
import { LawsNotice } from '@/features/regulations/LawsNotice'
import { useLabel, useLaws } from '@/features/regulations/useLaws'
import { today } from '@/features/regulations/useSearch'
import { categoryOf } from '@/lib/engine/category'
import { engineVersion, screen } from '@/lib/engine/client'
import type { OwnLists, LabelMap, ScreenOutcome } from '@/lib/engine/schema'
import { buildRows, Cancelled, guessMapping, runBatch, uniqueItems, columnLetter, type BatchRow, type Mapping } from '@/lib/io/batch'
import { toCsv } from '@/lib/io/csv'
import { download } from '@/lib/io/download'
import { readFile, readPasted, TableError, toXlsx, type Sheet as TableSheet, type TableErrorCode } from '@/lib/io/spreadsheet'
import { exportTable, queried, resultRows, type ResultRow } from './exportRows'

interface Run {
  headers: string[]
  rows: BatchRow[]
  laws: string[]
  /** The imported lists as they were when the run started. */
  own?: OwnLists
  asOf: string
  outcomes: Map<string, ScreenOutcome>
  labels: LabelMap
}

const rowId = (row: ResultRow) => String(row.line)

export function ImportsPage() {
  const { t } = useTranslation()
  const { status, laws, own, labels, retry } = useLaws()
  const [sheets, setSheets] = useState<TableSheet[]>([])
  const [sheetIndex, setSheetIndex] = useState(0)
  const [mapping, setMapping] = useState<Mapping>({ header: true, cas: 0, name: null })
  const [pasted, setPasted] = useState('')
  const [readError, setReadError] = useState<TableErrorCode | null>(null)
  const [asOf, setAsOf] = useState(today)
  const [excluded, setExcluded] = useState<string[]>([])
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
  const [cancelled, setCancelled] = useState(false)
  const [run, setRun] = useState<Run | null>(null)
  const [exportFailed, setExportFailed] = useState(false)
  const [open, setOpen] = useState<ResultRow | null>(null)
  const controller = useRef<AbortController | null>(null)
  const reading = useRef(0)
  const label = useLabel({ ...labels, ...run?.labels })

  // Leaving the page abandons the run.
  useEffect(() => () => controller.current?.abort(), [])

  const sheet = sheets[sheetIndex]
  const table = useMemo(() => (sheet ? buildRows(sheet, mapping) : null), [sheet, mapping])
  const items = useMemo(() => (table ? uniqueItems(table.rows) : []), [table])
  const selected = laws.filter((law) => !excluded.includes(law))
  const empty = table?.rows.filter((row) => !row.query).length ?? 0
  const mapped = mapping.cas !== null || mapping.name !== null

  /** Anything that changes the input or the question removes the results of the old one. */
  const reset = () => {
    controller.current?.abort()
    setProgress(null)
    setCancelled(false)
    setRun(null)
  }

  const load = async (read: () => Promise<TableSheet[]> | TableSheet[]) => {
    reset()
    const id = ++reading.current
    setReadError(null)
    setSheets([])
    try {
      const next = await read()
      if (id !== reading.current) return
      setSheets(next)
      setSheetIndex(0)
      setMapping(guessMapping(next[0]!))
    } catch (error) {
      if (id === reading.current) setReadError(error instanceof TableError ? error.code : 'unreadable')
    }
  }

  const execute = async (previous: Run | null) => {
    if (!table) return
    const current = new AbortController()
    controller.current?.abort()
    controller.current = current
    setCancelled(false)
    const question = previous ?? { headers: table.headers, rows: table.rows, laws: selected, own, asOf }
    // A retry asks again only for the inputs that failed.
    const wanted = uniqueItems(question.rows).filter((item) => {
      const outcome = previous?.outcomes.get(item.key)
      return !previous || !outcome || (!outcome.ok && outcome.error === 'failed')
    })
    setRun(null)
    setProgress({ done: 0, total: wanted.length })
    try {
      const answer = await runBatch(wanted, question.laws, question.asOf, (items, laws, asOf) => screen(items, laws, asOf, question.own), {
        signal: current.signal,
        onProgress: (done, total) => setProgress({ done, total }),
      })
      setRun({
        ...question,
        outcomes: new Map([...(previous?.outcomes ?? []), ...answer.outcomes]),
        labels: { ...previous?.labels, ...labels, ...answer.labels },
      })
      setProgress(null)
    } catch (error) {
      if (!(error instanceof Cancelled)) throw error
    }
  }

  const cancel = () => {
    controller.current?.abort()
    setProgress(null)
    setCancelled(true)
  }

  const results = useMemo(() => (run ? resultRows(run.rows, run.outcomes) : []), [run])
  const failed = results.filter((row) => row.state === 'failed').length

  const save = async (kind: 'csv' | 'xlsx') => {
    if (!run) return
    setExportFailed(false)
    try {
      const data = exportTable({ headers: run.headers, rows: results, laws: run.laws, label, t, asOf: run.asOf, engineVersion })
      const name = `chemilva-batch-${run.asOf}.${kind}`
      if (kind === 'csv') download(toCsv(data), 'text/csv;charset=utf-8', name)
      else download(await toXlsx(data), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', name)
    } catch {
      setExportFailed(true)
    }
  }

  const rowName = useCallback((row: ResultRow) => `${row.line} ${queried(row)}`, [])
  const columns = useMemo<Column<ResultRow>[]>(
    () => [
      { id: 'line', label: t('batch.line'), fixed: true, numeric: true, value: (r) => r.line },
      {
        id: 'queried',
        label: t('batch.queried'),
        fixed: true,
        value: queried,
        cell: (r) =>
          r.state === 'ok' ? (
            <Button variant="link" className="h-auto shrink p-0 text-left break-all whitespace-normal" onClick={() => setOpen(r)}>
              {queried(r)}
            </Button>
          ) : (
            queried(r)
          ),
      },
      { id: 'outcome', label: t('batch.outcome'), fixed: true, value: (r) => t(`batch.${r.state}`) },
      ...(run?.laws ?? []).map<Column<ResultRow>>((law) => {
        const of = (r: ResultRow) => (r.outcome?.ok ? r.outcome.results.find((x) => x.law === law) : undefined)
        return {
          id: law,
          label: label(law),
          value: (r) => {
            const result = of(r)
            return result ? t(`result.${categoryOf(result)}`) : ''
          },
          cell: (r) => {
            const result = of(r)
            return result ? <CategoryBadge category={categoryOf(result)} /> : null
          },
        }
      }),
    ],
    [t, run?.laws, label],
  )

  const columnSelect = (id: 'cas' | 'name', text: string) => (
    <Field className="w-56">
      <FieldLabel htmlFor={`column-${id}`}>{text}</FieldLabel>
      <Select
        value={mapping[id] === null ? 'none' : String(mapping[id])}
        onValueChange={(value) => {
          reset()
          setMapping({ ...mapping, [id]: value === 'none' ? null : Number(value) })
        }}
      >
        <SelectTrigger id={`column-${id}`}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="none">{t('batch.noColumn')}</SelectItem>
          {table?.headers.map((header, index) => (
            <SelectItem key={index} value={String(index)}>
              {columnLetter(index)}: {header}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </Field>
  )

  return (
    <div className="grid min-w-0 gap-4">
      <h1 className="text-xl font-semibold">{t('batch.title')}</h1>
      <div className="grid max-w-3xl gap-4">
        <Field>
          <FieldLabel htmlFor="batch-file">{t('batch.file')}</FieldLabel>
          <Input
            id="batch-file"
            type="file"
            accept=".csv,.tsv,.txt,.xlsx"
            onChange={(event) => {
              const file = event.target.files?.[0]
              event.target.value = ''
              if (file) void load(() => readFile(file))
            }}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="batch-paste">{t('batch.paste')}</FieldLabel>
          <Textarea id="batch-paste" rows={4} value={pasted} onChange={(event) => setPasted(event.target.value)} />
          <Button variant="outline" className="self-start" disabled={!pasted.trim()} onClick={() => void load(() => readPasted(pasted))}>
            {t('batch.read')}
          </Button>
        </Field>
        {readError && (
          <Alert variant="destructive">
            <AlertDescription>{t(`tableErrors.${readError}`)}</AlertDescription>
          </Alert>
        )}
        {table && (
          <>
            {sheets.length > 1 && (
              <Field className="w-56">
                <FieldLabel htmlFor="sheet">{t('batch.sheet')}</FieldLabel>
                <Select
                  value={String(sheetIndex)}
                  onValueChange={(value) => {
                    reset()
                    setSheetIndex(Number(value))
                    setMapping(guessMapping(sheets[Number(value)]!))
                  }}
                >
                  <SelectTrigger id="sheet">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {sheets.map((s, index) => (
                      <SelectItem key={s.name} value={String(index)}>
                        {s.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
            )}
            <Field orientation="horizontal">
              <Checkbox
                id="has-header"
                checked={mapping.header}
                onCheckedChange={(on) => {
                  reset()
                  setMapping({ ...mapping, header: !!on })
                }}
              />
              <FieldLabel htmlFor="has-header">{t('batch.header')}</FieldLabel>
            </Field>
            <div className="flex flex-wrap gap-3">
              {columnSelect('cas', t('batch.casColumn'))}
              {columnSelect('name', t('batch.nameColumn'))}
            </div>
            {!mapped && <FieldError>{t('batch.needColumn')}</FieldError>}
            <Field className="w-44">
              <FieldLabel htmlFor="batch-date">{t('search.asOf')}</FieldLabel>
              <Input
                id="batch-date"
                type="date"
                value={asOf}
                onChange={(event) => {
                  reset()
                  setAsOf(event.target.value)
                }}
              />
              {!asOf && <FieldError>{t('search.dateRequired')}</FieldError>}
            </Field>
            <LawsNotice status={status} retry={retry} />
            {status === 'ready' && (
              <LawPicker
                laws={laws}
                selected={selected}
                label={label}
                onChange={(next) => {
                  reset()
                  setExcluded(laws.filter((l) => !next.includes(l)))
                }}
                invalid={selected.length === 0}
              />
            )}
            <div className="grid gap-1 text-sm">
              <h2 className="text-base font-semibold">{t('batch.checkTitle')}</h2>
              <p data-testid="batch-summary">
                {t('batch.summary', {
                  rows: table.rows.length,
                  unique: items.length,
                  repeated: table.rows.length - empty - items.length,
                  empty,
                })}
              </p>
            </div>
            <div className="flex gap-2">
              <Button
                disabled={!mapped || !asOf || selected.length === 0 || progress !== null}
                onClick={() => void execute(null)}
              >
                {t('batch.run')}
              </Button>
              {progress && (
                <Button variant="outline" onClick={cancel}>
                  {t('batch.cancel')}
                </Button>
              )}
            </div>
          </>
        )}
        <div aria-live="polite" className="grid gap-2 text-sm">
          {progress && (
            <>
              <Progress value={progress.total ? (100 * progress.done) / progress.total : 100} />
              <p>{t('batch.progress', progress)}</p>
            </>
          )}
          {cancelled && <p>{t('batch.cancelled')}</p>}
        </div>
      </div>
      {run && (
        <>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => void save('csv')}>
              <Download aria-hidden />
              {t('batch.csv')}
            </Button>
            <Button variant="outline" onClick={() => void save('xlsx')}>
              <Download aria-hidden />
              {t('batch.xlsx')}
            </Button>
            {failed > 0 && <Button onClick={() => void execute(run)}>{t('batch.retry')}</Button>}
          </div>
          {exportFailed && (
            <Alert variant="destructive">
              <AlertDescription>{t('batch.exportFailed')}</AlertDescription>
            </Alert>
          )}
          <DataTable data={results} columns={columns} rowId={rowId} rowName={rowName} />
        </>
      )}
      <Sheet open={open !== null} onOpenChange={(value) => !value && setOpen(null)}>
        <SheetContent className="overflow-y-auto data-[side=right]:w-full data-[side=right]:sm:max-w-2xl">
          {open && run && open.outcome?.ok && (
            <>
              <SheetHeader>
                <SheetTitle>{queried(open)}</SheetTitle>
                <SheetDescription>
                  {t('batch.line')} {open.line}
                </SheetDescription>
              </SheetHeader>
              <div className="min-w-0 px-4 pb-6">
                <LawResults results={open.outcome.results} labels={run.labels} input={queried(open)} asOf={run.asOf} />
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>
    </div>
  )
}
