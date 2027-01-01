import { OCR_MARK } from '@/lib/received/ocr'
import { useLiveQuery } from 'dexie-react-hooks'
import { ArrowLeft, Download, Plus, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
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
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { NativeSelect } from '@/components/ui/native-select'
import { Input } from '@/components/ui/input'
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from '@/components/ui/resizable'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Text } from '@/features/sds/fields'
import { useWide } from '@/hooks/use-wide'
import { bases } from '@/lib/composition/model'
import { databases, type Attachment, type ReceivedDoc } from '@/lib/db/db'
import { confirmRows, deleteReceived, saveRows, updateReceived } from '@/lib/db/received'
import { extractSds } from '@/lib/engine/client'
import type { Extraction } from '@/lib/engine/schema'
import { candidates } from '@/lib/received/composition'
import { findComponents, findProductName, kindOf, type TextLine } from '@/lib/received/extract'
import { rowError, type Row } from '@/lib/received/model'
import { Adopt } from './Adopt'
import { OriginalView } from './OriginalView'
import { SourcePage } from './SourcePage'

export function ReceivedPage() {
  const { t } = useTranslation()
  const { id = '' } = useParams()
  const { workspace } = useStudio()
  const data = useLiveQuery(async () => {
    const db = databases[workspace]
    const doc = await db.received.get(id)
    if (!doc) return { doc: null }
    const [file, others] = await Promise.all([
      db.attachments.get(doc.attachmentId),
      db.received.where('projectId').equals(doc.projectId).toArray(),
    ])
    return { doc, file, others }
  }, [workspace, id])

  if (!data) return <p>{t('common.loading')}</p>
  if (!data.doc || !data.file) {
    return (
      <Link className="underline" to="/sds/inbox">
        {t('received.notFound')}
      </Link>
    )
  }
  return <Detail key={data.doc.id} doc={data.doc} file={data.file} others={data.others} />
}

function download(file: Attachment) {
  const url = URL.createObjectURL(new Blob([file.data], { type: 'application/octet-stream' }))
  const link = document.createElement('a')
  link.href = url
  link.download = file.name
  link.click()
  URL.revokeObjectURL(url)
}

/** The engine's reading of the text: undefined while it runs, 'none' if it failed or
 * the file already held structured values. */
function useReading(lines: TextLine[]): Extraction | 'none' | undefined {
  const structured = lines.some((l) => l.component)
  const [reading, setReading] = useState<Extraction | 'none'>()
  useEffect(() => {
    let current = true
    if (structured || lines.length === 0) return
    extractSds(lines.map(({ location, text }) => ({ location, text }))).then(
      (answer) => current && setReading(answer.ok ? answer.value : 'none'),
      () => current && setReading('none'),
    )
    return () => {
      current = false
    }
  }, [lines, structured])
  if (lines.length === 0) return { status: 'no_composition', components: [], unread: [], reasons: [] }
  return structured ? { status: 'no_composition', components: [], unread: [], reasons: [] } : reading
}

function Detail({ doc, file, others }: { doc: ReceivedDoc; file: Attachment; others: ReceivedDoc[] }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { workspace } = useStudio()
  const wide = useWide(1100)
  const [rows, setRows] = useState<Row[]>(doc.rows)
  const [failed, setFailed] = useState(false)
  // The stored file does not change, so it is taken once and the viewer is not reopened.
  const [original] = useState(file)
  const kind = kindOf(file.name)
  const viewable = kind === 'pdf' || kind === 'docx' ? kind : null
  const reading = useReading(doc.lines)
  // Without a composition section the engine has nothing to say, and lines with a CAS
  // number are offered instead.
  const extraction = reading && reading !== 'none' && reading.status !== 'no_composition' ? reading : null
  const found = reading === undefined ? [] : extraction ? candidates(extraction) : findComponents(doc.lines)
  const ignored = new Set(doc.ignored)
  const unread = extraction?.unread.filter((l) => !ignored.has(l.index)) ?? []
  const [tab, setTab] = useState('original')
  const [focus, setFocus] = useState<number | null>(null)
  const named = findProductName(doc.lines)
  const invalid = rows.some((r) => rowError(r))

  const write = (next: Row[]) => {
    setRows(next)
    setFailed(false)
    saveRows(workspace, doc.id, next).catch(() => setFailed(true))
  }
  const edit = (index: number, patch: Partial<Row>) => write(rows.map((r, i) => (i === index ? { ...r, ...patch } : r)))
  const newRow = (values: Partial<Row> = {}): Row => ({
    id: crypto.randomUUID(),
    name: '',
    cas: '',
    min: '',
    max: '',
    basis: 'mass_percent',
    location: '',
    ...values,
  })
  const takenRow = ({ name, cas, min, max, location, written, basis }: (typeof found)[number]) =>
    newRow({ name, cas, min, max, location, ...(written && { written }), ...(basis && { basis }) })
  const taken = (f: (typeof found)[number]) =>
    rows.some((r) => r.location === f.location && r.cas === f.cas && (f.cas !== '' || r.name === f.name))
  const area = focus === null ? undefined : doc.lines[focus]?.area
  const showLine = (index: number) => {
    setFocus(index)
    if (kind === 'pdf' && doc.lines[index]?.area) return setTab('source')
    setTab('text')
    requestAnimationFrame(() => document.getElementById(`line-${index}`)?.scrollIntoView({ block: 'center' }))
  }
  const ignore = (index: number) => void updateReceived(workspace, doc.id, { ignored: [...ignored, index] }).catch(() => setFailed(true))

  const text = (
    <div className="max-h-[65vh] overflow-auto rounded-lg border">
      {doc.lines.length === 0 ? (
        <p className="p-3">{t('received.noText')}</p>
      ) : (
        <Table>
          <TableBody>
            {doc.lines.map((line, i) => (
              <TableRow key={i} id={`line-${i}`} className={focus === i ? 'bg-accent' : undefined} aria-current={focus === i || undefined}>
                <TableCell className="text-muted-foreground align-top text-xs">{line.location}</TableCell>
                <TableCell className="break-all whitespace-pre-wrap">{line.text}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </div>
  )

  const left = (
    <div className="grid min-w-0 content-start gap-2">
      <Button variant="outline" size="sm" className="justify-self-start" onClick={() => download(original)}>
        <Download aria-hidden />
        {t('received.download')}
      </Button>
      {viewable ? (
        <Tabs value={tab} onValueChange={setTab} className="min-w-0">
          <TabsList>
            <TabsTrigger value="original">{t('received.original')}</TabsTrigger>
            <TabsTrigger value="text">{t('received.text')}</TabsTrigger>
            {kind === 'pdf' && area && <TabsTrigger value="source">{t('received.source')}</TabsTrigger>}
          </TabsList>
          <TabsContent value="original">
            <OriginalView file={original} kind={viewable} />
          </TabsContent>
          <TabsContent value="text">{text}</TabsContent>
          {kind === 'pdf' && area && (
            <TabsContent value="source">
              <SourcePage file={original} area={area} text={doc.lines[focus!]!.text} />
            </TabsContent>
          )}
        </Tabs>
      ) : (
        text
      )}
    </div>
  )

  const right = (
    <div className="grid min-w-0 content-start gap-4">
      <section className="grid gap-2" aria-label={t('received.candidates')}>
        <h2 className="text-base font-semibold">{t('received.candidates')}</h2>
        <p className="text-muted-foreground">{t('received.candidatesHelp')}</p>
        {reading === undefined && <p>{t('common.loading')}</p>}
        {reading === 'none' && <p className="text-muted-foreground">{t('received.engineFailed')}</p>}
        {reading && reading !== 'none' && reading.status === 'no_composition' && found.length > 0 && (
          <p className="text-muted-foreground">{t('received.noSection')}</p>
        )}
        {extraction && unread.length > 0 && (
          <Alert>
            <AlertDescription>{t('received.unread', { number: unread.length })}</AlertDescription>
          </Alert>
        )}
        {reading !== undefined && found.length === 0 && <p>{t('received.noCandidates')}</p>}
        <ul className="grid gap-1">
          {found.map((f, i) => (
            <li key={i} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-2">
              <span className="break-all">
                {f.line === undefined ? (
                  <span className="text-muted-foreground">{f.location}</span>
                ) : (
                  <button type="button" className="text-muted-foreground underline" onClick={() => showLine(f.line!)}>
                    {f.location}
                  </button>
                )}{' '}
                {f.name}
                {f.cas && ` · ${f.cas}`}
                {f.min && ` · ${f.min === f.max ? f.min : `${f.min}–${f.max}`} %`}
                {f.written && <span className="text-muted-foreground"> · {t('received.written', { text: f.written })}</span>}
                {f.reasons?.map((r) => (
                  <span key={r} className="text-muted-foreground block">
                    {t(`received.reason_${r}`, { defaultValue: r })}
                  </span>
                ))}
                {f.unsure && <span className="text-destructive block">{t(f.location.endsWith(OCR_MARK) ? 'received.ocrCheck' : 'received.unsure')}</span>}
              </span>
              <Button size="sm" variant="outline" disabled={taken(f)} onClick={() => write([...rows, takenRow(f)])}>
                {t(taken(f) ? 'received.taken' : 'received.take')}
              </Button>
            </li>
          ))}
        </ul>
        {found.some((f) => !f.unsure && !taken(f)) && (
          <Button
            variant="outline"
            className="justify-self-start"
            onClick={() => write([...rows, ...found.filter((f) => !f.unsure && !taken(f)).map(takenRow)])}
          >
            {t('received.takeAll')}
          </Button>
        )}
      </section>

      {unread.length > 0 && (
        <section className="grid gap-2" aria-label={t('received.unreadTitle')}>
          <h2 className="text-base font-semibold">{t('received.unreadTitle')}</h2>
          <ul className="grid gap-1">
            {unread.map((line) => (
              <li key={line.index} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-2">
                <span className="break-all whitespace-pre-wrap">
                  <button type="button" className="text-muted-foreground underline" onClick={() => showLine(line.index)}>
                    {line.location}
                  </button>{' '}
                  {line.text}
                </span>
                <Button size="sm" variant="outline" onClick={() => ignore(line.index)}>
                  {t('received.notComponent')}
                </Button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="grid gap-2" aria-label={t('received.rows')}>
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-base font-semibold">{t('received.rows')}</h2>
          <Badge variant={doc.confirmedAt ? 'secondary' : 'outline'}>
            {t(`received.status_${doc.confirmedAt ? 'confirmed' : 'unconfirmed'}`)}
          </Badge>
        </div>
        <div className="min-w-0 rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t('received.component')}</TableHead>
                <TableHead>CAS</TableHead>
                <TableHead>{t('sds.min')}</TableHead>
                <TableHead>{t('sds.max')}</TableHead>
                <TableHead>{t('formulation.basis')}</TableHead>
                <TableHead>{t('received.location')}</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row, i) => {
                const error = rowError(row)
                return (
                  <TableRow key={row.id} data-testid="row">
                    <TableCell className="min-w-32 align-top">
                      <Input aria-label={t('received.cell', { field: t('received.component'), number: i + 1 })} value={row.name} onChange={(e) => edit(i, { name: e.target.value })} />
                      {error && <p className="text-destructive pt-1 text-xs whitespace-normal">{t(`received.row_${error}`)}</p>}
                    </TableCell>
                    <TableCell className="min-w-28 align-top">
                      <Input aria-label={t('received.cell', { field: 'CAS', number: i + 1 })} value={row.cas} onChange={(e) => edit(i, { cas: e.target.value })} />
                    </TableCell>
                    {(['min', 'max'] as const).map((key) => (
                      <TableCell key={key} className="min-w-20 align-top">
                        <Input
                          aria-label={t('received.cell', { field: t(`sds.${key}`), number: i + 1 })}
                          className="text-right tabular-nums"
                          inputMode="decimal"
                          value={row[key]}
                          onChange={(e) => edit(i, { [key]: e.target.value.trim() })}
                        />
                      </TableCell>
                    ))}
                    <TableCell className="align-top">
                      <NativeSelect
                        aria-label={t('received.cell', { field: t('formulation.basis'), number: i + 1 })}
                        className="border-input bg-background h-8 rounded-lg border px-2"
                        value={row.basis}
                        onChange={(e) => edit(i, { basis: e.target.value as Row['basis'] })}
                      >
                        {bases.map((b) => (
                          <option key={b} value={b}>
                            {t(`formulation.${b}`)}
                          </option>
                        ))}
                      </NativeSelect>
                    </TableCell>
                    <TableCell className="align-top text-xs">
                      {row.location}
                      {row.written && <p className="text-muted-foreground whitespace-normal">{t('received.written', { text: row.written })}</p>}
                    </TableCell>
                    <TableCell className="align-top">
                      <Button variant="ghost" size="icon" aria-label={t('received.removeRow', { number: i + 1 })} onClick={() => write(rows.filter((_, j) => j !== i))}>
                        <Trash2 aria-hidden />
                      </Button>
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        </div>
        <p className="text-muted-foreground">{t('received.blankAmount')}</p>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => write([...rows, newRow()])}>
            <Plus aria-hidden />
            {t('received.addRow')}
          </Button>
          <Button
            disabled={rows.length === 0 || invalid || !!doc.confirmedAt}
            onClick={() => void confirmRows(workspace, doc.id).catch(() => setFailed(true))}
          >
            {t('received.confirm')}
          </Button>
        </div>
        {failed && (
          <Alert variant="destructive">
            <AlertDescription>{t('formulation.failed')}</AlertDescription>
          </Alert>
        )}
      </section>

      <Adopt doc={doc} file={file} others={others} />
    </div>
  )

  return (
    <div className="grid min-w-0 gap-3 text-sm">
      <Link className="text-muted-foreground flex items-center gap-1" to="/sds/inbox">
        <ArrowLeft className="size-4" aria-hidden />
        {t('nav.received')}
      </Link>
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-semibold break-all">
          {doc.productCode} {doc.productName}
        </h1>
        <Badge variant="outline">{t(`received.kind_${doc.kind}`)}</Badge>
      </div>
      <p className="text-muted-foreground break-all">
        {t('received.meta', { file: file.name, issued: doc.issuedOn || '—', received: doc.receivedOn })}
      </p>
      {named && <p className="text-muted-foreground break-all">{t('received.nameAt', named)}</p>}
      <div className="flex flex-wrap items-end gap-3">
        <div className="w-44">
          <Text
            id="review-by"
            type="date"
            label={t('received.reviewBy')}
            value={doc.reviewBy}
            onChange={(reviewBy) => void updateReceived(workspace, doc.id, { reviewBy }).catch(() => setFailed(true))}
          />
        </div>
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <Button variant="ghost">{t('received.delete')}</Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{t('received.delete')}</AlertDialogTitle>
              <AlertDialogDescription>{t('received.deleteHelp')}</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>{t('common.cancel')}</AlertDialogCancel>
              <AlertDialogAction
                onClick={() =>
                  void deleteReceived(workspace, doc.id).then(
                    () => navigate('/sds/inbox'),
                    () => setFailed(true),
                  )
                }
              >
                {t('received.delete')}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
      {wide ? (
        <ResizablePanelGroup orientation="horizontal" className="min-w-0 items-start">
          <ResizablePanel defaultSize="45%" minSize="25%" className="pr-3">
            {left}
          </ResizablePanel>
          <ResizableHandle withHandle />
          <ResizablePanel defaultSize="55%" minSize="35%" className="pl-3">
            {right}
          </ResizablePanel>
        </ResizablePanelGroup>
      ) : (
        <div className="grid min-w-0 gap-4">
          {left}
          {right}
        </div>
      )}
    </div>
  )
}
