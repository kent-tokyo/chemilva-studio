import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate, useParams } from 'react-router'
import { toast } from 'sonner'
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
} from '@/components/ui/alert-dialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Field, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from '@/components/ui/resizable'
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useFormulations } from '@/features/items/useFormulations'
import { useWide } from '@/hooks/use-wide'
import { databases, type SdsRecord, type SdsRevision } from '@/lib/db/db'
import { deleteSdsDraft, duplicateSds, issueSds, reviseSds, saveSdsDraft } from '@/lib/db/sds'
import { sdsRoundtrip, sdsToMhlw, sdsValidate, type PathValue } from '@/lib/engine/client'
import type { SdsReport } from '@/lib/engine/schema'
import { leaksOf, type Withheld } from '@/lib/sds/masking'
import { statusOf, targetOf, type SdsDocument } from '@/lib/sds/model'
import { downloadJson, today } from './download'
import { Editor, type Target } from './Editor'
import { Refresh } from './Refresh'
import { SdsSheet } from './SdsSheet'

export function SdsEditPage() {
  const { t } = useTranslation()
  const { id = '' } = useParams()
  const { workspace } = useStudio()
  const [chosen, setChosen] = useState<string | null>(null)
  const data = useLiveQuery(async () => {
    const db = databases[workspace]
    const record = await db.sds.get(id)
    return { record, revisions: await db.sdsRevisions.where('sdsId').equals(id).sortBy('number') }
  }, [workspace, id])

  if (!data) return <p>{t('common.loading')}</p>
  const revision = data.revisions.find((r) => r.id === chosen) ?? data.revisions.at(-1)
  if (!data.record || !revision) {
    return (
      <Link className="underline" to="/sds">
        {t('sds.notFound')}
      </Link>
    )
  }
  return (
    <Detail
      key={`${revision.id} ${revision.status}`}
      record={data.record}
      revision={revision}
      revisions={data.revisions}
      choose={setChosen}
    />
  )
}

/** Holds the edited copy, saves it shortly after each change and keeps the findings current. */
function useDraft(revision: SdsRevision) {
  const { workspace } = useStudio()
  const [draft, setDraft] = useState({
    document: revision.document,
    manual: revision.manual,
    logo: revision.logo,
    withheld: revision.withheld ?? [],
  })
  const [report, setReport] = useState<{ json: string; value: SdsReport | null; message: string } | null>(null)
  const latest = useRef(draft)
  const written = useRef<Promise<unknown>>(Promise.resolve())
  const request = useRef(0)
  const json = JSON.stringify(draft.document)

  useEffect(() => {
    const number = ++request.current
    const timer = setTimeout(() => {
      sdsValidate(json).then(
        (answer) => {
          // An answer for an older text is dropped.
          if (number !== request.current) return
          setReport({ json, value: answer.ok ? answer.value : null, message: answer.ok ? '' : answer.message })
        },
        (error) => number === request.current && setReport({ json, value: null, message: String(error) }),
      )
    }, 300)
    return () => clearTimeout(timer)
  }, [json])

  // Written at once, so the header never says saved while a change is only on screen.
  // IndexedDB applies the writes in the order they are started.
  const change = (document: SdsDocument, keys: string[] = [], logo?: string, withheld?: Withheld[]) => {
    if (revision.status !== 'draft') return
    const next = {
      document,
      manual: [...new Set([...latest.current.manual, ...keys])],
      logo: logo ?? latest.current.logo,
      withheld: withheld ?? latest.current.withheld,
    }
    latest.current = next
    setDraft(next)
    written.current = saveSdsDraft(workspace, revision.id, next).catch(() => undefined)
  }

  return { draft, change, flush: () => written.current, report: report?.json === json ? report : null }
}

function Detail({
  record,
  revision,
  revisions,
  choose,
}: {
  record: SdsRecord
  revision: SdsRevision
  revisions: SdsRevision[]
  choose: (id: string | null) => void
}) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { workspace } = useStudio()
  const data = useFormulations()
  const wide = useWide(1280)
  const { draft, change, flush, report } = useDraft(revision)
  const [target, setTarget] = useState<Target>('header')
  const [tab, setTab] = useState('findings')
  const [listOpen, setListOpen] = useState(false)
  const [dialog, setDialog] = useState<'revise' | 'delete' | null>(null)
  const [lost, setLost] = useState<{ text: string; lost: PathValue[] } | null>(null)
  const [reason, setReason] = useState('')
  const [problem, setProblem] = useState('')
  const [busy, setBusy] = useState(false)
  const editable = revision.status === 'draft'
  const d = draft.document
  const findings = report?.value?.findings ?? []
  const errors = findings.filter((f) => f.level === 'error').length
  const newest = revisions.at(-1)
  const leaks = leaksOf(d, draft.withheld)

  const act = async (action: () => Promise<unknown>) => {
    setProblem('')
    setBusy(true)
    try {
      await action()
    } catch {
      setProblem(t('sds.failed'))
    } finally {
      setBusy(false)
    }
  }

  const go = (next: Target) => {
    setTarget(next)
    setListOpen(false)
    requestAnimationFrame(() => document.getElementById('sds-editor')?.focus())
  }

  const issue = () =>
    act(async () => {
      await flush()
      if (leaks.length > 0) return setProblem(t('sds.leaks', { list: leaks.join(', ') }))
      // Judge exactly what is about to be issued, not the last answer on screen.
      const answer = await sdsValidate(JSON.stringify(d))
      const blocking = answer.ok ? answer.value.findings.filter((f) => f.level === 'error').length : 1
      if (blocking > 0) {
        setTab('findings')
        setProblem(t('sds.blocked', { number: blocking }))
        return
      }
      await issueSds(workspace, revision.id, blocking)
      toast.success(t('formulation.issuedDone'))
    })

  const exportStudio = () =>
    act(async () => {
      const answer = await sdsRoundtrip(JSON.stringify(d))
      if (!answer.ok) return setProblem(answer.message)
      downloadJson(`${record.title}-v${revision.number}.json`, JSON.stringify(answer.value, null, 2))
    })

  const exportMhlw = () =>
    act(async () => {
      const answer = await sdsToMhlw(JSON.stringify(d))
      if (!answer.ok) return setProblem(answer.message)
      // Nothing is written until the author has seen what the format cannot hold.
      setLost({ text: JSON.stringify(answer.value.mhlw, null, 2), lost: answer.value.not_written })
    })

  const list = (
    <nav aria-label={t('sds.sections')}>
      <ul className="grid gap-1">
        {(['header', ...d.sections.map((s) => s.number), 'sources'] as Target[]).map((key) => {
          const section = typeof key === 'number' ? d.sections[key - 1]! : null
          const own = findings.filter((f) => targetOf(f.path) === key)
          const bad = own.filter((f) => f.level === 'error').length
          return (
            <li key={key}>
              <Button
                variant={target === key ? 'secondary' : 'ghost'}
                size="sm"
                aria-current={target === key ? 'true' : undefined}
                className="h-auto w-full justify-between gap-2 py-1 text-left whitespace-normal"
                onClick={() => go(key)}
              >
                <span>{typeof key === 'number' ? `${key}. ${t(`sdsDoc.section${key}` as 'sdsDoc.section1')}` : t(`sds.${key}`)}</span>
                <span className="flex shrink-0 gap-1">
                  {section && statusOf(section) !== 'reported' && <Badge variant="outline">{t(`sds.state_${statusOf(section)}`)}</Badge>}
                  {bad > 0 && <Badge variant="destructive">{t('sds.errorCount', { number: bad })}</Badge>}
                </span>
              </Button>
            </li>
          )
        })}
      </ul>
    </nav>
  )

  const editor = data && (
    <div id="sds-editor" tabIndex={-1} className="min-w-0 outline-none">
      <Editor
        target={target}
        document={d}
        logo={draft.logo}
        withheld={draft.withheld}
        disabled={!editable}
        change={change}
      />
    </div>
  )

  const side = (
    <Tabs value={tab} onValueChange={setTab} className="min-w-0">
      <TabsList>
        <TabsTrigger value="findings">{t('sds.findings')}</TabsTrigger>
        <TabsTrigger value="sources">{t('sds.sources')}</TabsTrigger>
        <TabsTrigger value="preview">{t('sds.preview')}</TabsTrigger>
      </TabsList>
      <TabsContent value="findings">
        {!report ? (
          <p>{t('sds.checking')}</p>
        ) : !report.value ? (
          <Alert variant="destructive">
            <AlertDescription className="break-all">{report.message}</AlertDescription>
          </Alert>
        ) : (
          <div className="grid gap-2">
            <p data-testid="sds-outcome">{t('sds.summary', { errors, warnings: findings.filter((f) => f.level === 'warning').length })}</p>
            <p className="text-muted-foreground text-xs">{t('sds.checkScope')}</p>
            <ul className="grid gap-1">
              {findings.map((f, i) => (
                <li key={i}>
                  <Button
                    variant="outline"
                    className="h-auto w-full justify-start gap-2 text-left whitespace-normal"
                    onClick={() => go(targetOf(f.path))}
                  >
                    <Badge variant={f.level === 'error' ? 'destructive' : 'secondary'}>{t(`sds.level_${f.level}`)}</Badge>
                    <span className="break-all">
                      {f.path}: {f.message}
                    </span>
                  </Button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </TabsContent>
      <TabsContent value="sources">
        {Object.keys(d.sources).length === 0 ? (
          <p>{t('sds.noSources')}</p>
        ) : (
          <ul className="grid gap-2 break-all">
            {Object.entries(d.sources).map(([sid, s]) => (
              <li key={sid} className="rounded-lg border p-2">
                <p className="font-medium">
                  [{sid}] {s.title}
                </p>
                <p>
                  {s.publisher} · {s.retrieved_on}
                </p>
                <p>{s.url}</p>
              </li>
            ))}
          </ul>
        )}
      </TabsContent>
      <TabsContent value="preview" className="max-h-[75vh] overflow-auto rounded-lg border bg-white p-3">
        <SdsSheet document={d} status={revision.status} logo={draft.logo} reason={revision.reason} />
      </TabsContent>
    </Tabs>
  )

  return (
    <div className="grid min-w-0 gap-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-semibold break-all">{record.title}</h1>
        <Badge variant={editable ? 'outline' : 'secondary'}>{t(`formulation.${revision.status}`)}</Badge>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex flex-wrap gap-1" role="group" aria-label={t('sds.revision')}>
          {revisions.map((r) => (
            <Button
              key={r.id}
              size="sm"
              variant={r.id === revision.id ? 'secondary' : 'ghost'}
              aria-pressed={r.id === revision.id}
              onClick={() => void flush().then(() => choose(r.id))}
            >
              v{r.number}
            </Button>
          ))}
        </div>
        {editable ? (
          <Button size="sm" disabled={busy || !report} onClick={() => void issue()}>
            {t('formulation.issue')}
          </Button>
        ) : (
          newest?.status === 'issued' && (
            <Button size="sm" onClick={() => setDialog('revise')}>
              {t('formulation.revise')}
            </Button>
          )
        )}
        <Button size="sm" variant="outline" asChild>
          <Link to={`/sds/${record.id}/print/${revision.id}`}>{t('sds.print')}</Link>
        </Button>
        <Button size="sm" variant="outline" disabled={busy} onClick={() => void exportStudio()}>
          {t('sds.exportJson')}
        </Button>
        <Button size="sm" variant="outline" disabled={busy} onClick={() => void exportMhlw()}>
          {t('sds.exportMhlw')}
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={busy}
          onClick={() =>
            void act(async () => {
              await flush()
              const copy = await duplicateSds(workspace, record.id, t('sds.copyOf', { name: record.title }).slice(0, 300))
              if (copy) await navigate(`/sds/${copy}/edit`)
            })
          }
        >
          {t('formulation.duplicateAction')}
        </Button>
        {editable && data && (
          <Refresh revision={revision} record={record} document={d} manual={draft.manual} data={data} change={change} />
        )}
        {editable && (
          <Button size="sm" variant="ghost" onClick={() => setDialog('delete')}>
            {t('formulation.delete')}
          </Button>
        )}
      </div>
      {revision.reason && <p>{t('sds.reasonShown', { reason: revision.reason })}</p>}
      {!editable && <p className="text-muted-foreground">{t('sds.immutable')}</p>}
      {d.jurisdiction === 'CN' && d.language !== 'zh-CN' && (
        <Alert>
          <AlertDescription>{t('sds.chineseRequired')}</AlertDescription>
        </Alert>
      )}
      {editable && leaks.length > 0 && (
        <Alert variant="destructive">
          <AlertDescription className="break-all">{t('sds.leaks', { list: leaks.join(', ') })}</AlertDescription>
        </Alert>
      )}
      {problem && (
        <Alert variant="destructive">
          <AlertDescription className="break-all">{problem}</AlertDescription>
        </Alert>
      )}
      {wide ? (
        <ResizablePanelGroup orientation="horizontal" className="min-w-0 items-start">
          <ResizablePanel defaultSize="22%" minSize="15%" className="pr-2">
            {list}
          </ResizablePanel>
          <ResizableHandle withHandle />
          <ResizablePanel defaultSize="43%" minSize="30%" className="px-3">
            {editor}
          </ResizablePanel>
          <ResizableHandle withHandle />
          <ResizablePanel defaultSize="35%" minSize="25%" className="pl-2">
            {side}
          </ResizablePanel>
        </ResizablePanelGroup>
      ) : (
        <div className="grid min-w-0 gap-4">
          <Sheet open={listOpen} onOpenChange={setListOpen}>
            <SheetTrigger asChild>
              <Button variant="outline" className="justify-self-start">
                {t('sds.sections')}
              </Button>
            </SheetTrigger>
            <SheetContent side="left" className="overflow-y-auto">
              <SheetHeader>
                <SheetTitle>{t('sds.sections')}</SheetTitle>
              </SheetHeader>
              <div className="px-3 pb-3">{list}</div>
            </SheetContent>
          </Sheet>
          {editor}
          {side}
        </div>
      )}

      <Dialog open={dialog === 'revise'} onOpenChange={(open) => !open && setDialog(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('formulation.revise')}</DialogTitle>
            <DialogDescription>{t('sds.reviseHelp')}</DialogDescription>
          </DialogHeader>
          <Field>
            <FieldLabel htmlFor="sds-reason">{t('sds.reason')}</FieldLabel>
            <Input id="sds-reason" maxLength={1000} value={reason} onChange={(e) => setReason(e.target.value)} />
          </Field>
          <DialogFooter>
            <Button
              disabled={!reason.trim()}
              onClick={() =>
                void act(async () => {
                  await reviseSds(workspace, record.id, reason.trim(), today())
                  setDialog(null)
                  choose(null)
                })
              }
            >
              {t('formulation.revise')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={dialog === 'delete'} onOpenChange={(open) => !open && setDialog(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('formulation.deleteTitle', { number: revision.number })}</AlertDialogTitle>
            <AlertDialogDescription>{t('sds.deleteHelp')}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('common.cancel')}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() =>
                void act(async () => {
                  await deleteSdsDraft(workspace, revision.id)
                  choose(null)
                  if (revisions.length === 1) await navigate('/sds')
                })
              }
            >
              {t('formulation.delete')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog open={lost !== null} onOpenChange={(open) => !open && setLost(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('sds.exportMhlw')}</DialogTitle>
            <DialogDescription>{t('sds.notWritten', { number: lost?.lost.length ?? 0 })}</DialogDescription>
          </DialogHeader>
          <ul className="max-h-64 overflow-auto text-sm break-all">
            {lost?.lost.map((l, i) => (
              <li key={i}>{l.path}</li>
            ))}
          </ul>
          <DialogFooter>
            <Button
              onClick={() => {
                downloadJson(`${record.title}-v${revision.number}-mhlw.json`, lost!.text)
                setLost(null)
              }}
            >
              {t('sds.download')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
