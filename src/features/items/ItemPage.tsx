import { ArrowLeft, Copy, GitCompare, Pencil } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate, useParams } from 'react-router'
import { toast } from 'sonner'
import { useStudio } from '@/app/context'
import { RecordDialog, type RecordForm } from '@/components/shared/RecordDialog'
import { useFields } from '@/components/shared/useFields'
import { labelOf, nameOf } from '@/lib/names'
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { linksOf, masterChoices } from '@/features/masters/choices'
import { useMasters, type Masters } from '@/features/masters/useMasters'
import { formatAmount } from '@/lib/composition/model'
import type { Item, ItemKind, Revision } from '@/lib/db/db'
import {
  createSwitchDraft,
  deleteRevision,
  duplicateItem,
  InUse,
  InvalidLines,
  issueRevision,
  reviseItem,
  saveDraft,
  updateItem,
} from '@/lib/db/formulations'
import { componentName } from './describe'
import { Discontinuation } from './Discontinuation'
import { LineEditor } from './LineEditor'
import { Structure } from './Structure'
import { useFormulations, type Formulations } from './useFormulations'

export function ItemPage({ kind }: { kind: ItemKind }) {
  const { t } = useTranslation()
  const { id = '' } = useParams()
  const data = useFormulations()
  const masters = useMasters()
  const item = data?.items.get(id)
  // Editing before the masters are known would clear what was chosen in them.
  if (!data || !masters) return <p>{t('common.loading')}</p>
  if (!item || item.kind !== kind) {
    return (
      <div className="grid justify-items-start gap-2 text-sm">
        <p>{t('formulation.notFound')}</p>
        <Link className="underline" to={`/${kind}s`}>
          {t(`nav.${kind}s`)}
        </Link>
      </div>
    )
  }
  return <Detail key={item.id} item={item} data={data} masters={masters} />
}

function Detail({ item, data, masters }: { item: Item; data: Formulations; masters: Masters }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { workspace } = useStudio()
  const [chosen, setChosen] = useState<string | null>(null)
  const [form, setForm] = useState<RecordForm | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const fields = useFields(item.kind)
  const revisions = data.of(item.id)
  const newest = revisions.at(-1)
  const revision = revisions.find((r) => r.id === chosen) ?? newest
  if (!revision) return null

  const act = async (action: () => Promise<unknown>) => {
    setProblem(null)
    try {
      await action()
    } catch (error) {
      if (error instanceof InUse) setProblem(t('formulation.cannotDelete', { users: error.usages.join(', ') }))
      else setProblem(t(error instanceof InvalidLines ? 'formulation.cannotIssue' : 'formulation.failed'))
    }
  }

  const values = {
    code: item.code,
    name: item.name,
    supplierId: item.supplierId,
    names: item.names,
    custom: item.custom,
    links: linksOf(masters, item.kind, item.id),
  }
  const suppliers = item.kind === 'material' ? [...data.suppliers.values()] : undefined

  return (
    <div className="grid min-w-0 gap-4">
      <Link className="text-muted-foreground flex items-center gap-1 text-sm" to={`/${item.kind}s`}>
        <ArrowLeft className="size-4" aria-hidden />
        {t(`nav.${item.kind}s`)}
      </Link>
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-semibold break-all">
          {item.code} {nameOf(item)}
        </h1>
        {item.archived && <Badge variant="outline">{t('formulation.archived')}</Badge>}
        <Button
          variant="ghost"
          size="sm"
          onClick={() =>
            setForm({
              title: t('formulation.edit'),
              initial: values,
              save: (values) => updateItem(workspace, item.id, values),
            })
          }
        >
          <Pencil aria-hidden />
          {t('formulation.edit')}
        </Button>
        {item.kind === 'product' && (
          <Button variant="ghost" size="sm" asChild>
            <Link to={`/products/${item.id}/scenarios`}>
              <GitCompare aria-hidden />
              {t('compare.title')}
            </Link>
          </Button>
        )}
        <Button
          variant="ghost"
          size="sm"
          onClick={() =>
            setForm({
              title: t('formulation.duplicateTitle', { name: item.code }),
              initial: { ...values, code: '' },
              save: async (next) => {
                const copy = await duplicateItem(workspace, item, revision, next.code, next.name, next)
                await navigate(`/${copy.kind}s/${copy.id}`)
              },
            })
          }
        >
          <Copy aria-hidden />
          {t('formulation.duplicateAction')}
        </Button>
      </div>
      {item.supplierId && (
        <p className="text-muted-foreground text-sm">
          {t('formulation.supplier')}: {nameOf(data.suppliers.get(item.supplierId) ?? { name: '' })}
        </p>
      )}
      {fields.some((f) => item.custom?.[f.id]) && (
        <dl className="grid gap-x-4 gap-y-1 text-sm sm:grid-cols-[max-content_1fr]">
          {fields
            .filter((f) => item.custom?.[f.id])
            .map((f) => (
              <div key={f.id} className="contents">
                <dt className="text-muted-foreground">{labelOf(f.labels)}</dt>
                <dd className="break-all">{item.custom?.[f.id]}</dd>
              </div>
            ))}
        </dl>
      )}
      {masters.of(item.kind).length > 0 && (
        <dl className="text-muted-foreground flex flex-wrap gap-x-4 gap-y-1 text-sm">
          {masters.of(item.kind).map((master) => {
            const record = masters.chosen(item.id, master.id)
            return (
              <div key={master.id} className="flex gap-1 break-all">
                <dt>{master.name}:</dt>
                <dd>{record ? `${record.code} ${record.name}` : t('master.none')}</dd>
              </div>
            )
          })}
        </dl>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Select value={revision.id} onValueChange={setChosen}>
          <SelectTrigger aria-label={t('formulation.version')} className="w-52">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {revisions.map((r) => (
              <SelectItem key={r.id} value={r.id}>
                v{r.number} {t(`formulation.${r.status}`)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Badge variant={revision.status === 'issued' ? 'secondary' : 'outline'}>{t(`formulation.${revision.status}`)}</Badge>
        {revision.status === 'draft' ? (
          <Button
            onClick={() =>
              void act(async () => {
                await issueRevision(workspace, revision.id)
                toast.success(t('formulation.issuedDone'))
              })
            }
          >
            {t('formulation.issue')}
          </Button>
        ) : (
          newest?.status === 'issued' && (
            <Button onClick={() => void act(async () => setChosen(await reviseItem(workspace, item)))}>
              {t('formulation.revise')}
            </Button>
          )
        )}
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <Button variant="outline">{t('formulation.delete')}</Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{t('formulation.deleteTitle', { number: revision.number })}</AlertDialogTitle>
              <AlertDialogDescription>
                {t(revisions.length === 1 ? 'formulation.deleteLast' : 'formulation.deleteHelp')}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>{t('common.cancel')}</AlertDialogCancel>
              <AlertDialogAction
                onClick={() =>
                  void act(async () => {
                    await deleteRevision(workspace, revision.id)
                    setChosen(null)
                    if (revisions.length === 1) await navigate(`/${item.kind}s`)
                  })
                }
              >
                {t('formulation.delete')}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
      {problem && (
        <Alert variant="destructive">
          <AlertDescription>{problem}</AlertDescription>
        </Alert>
      )}
      <Tabs defaultValue="composition" className="min-w-0">
        <TabsList>
          <TabsTrigger value="composition">{t('formulation.composition')}</TabsTrigger>
          <TabsTrigger value="structure">{t('formulation.structure')}</TabsTrigger>
          {item.kind === 'material' && <TabsTrigger value="usage">{t('formulation.usage')}</TabsTrigger>}
        </TabsList>
        <TabsContent value="composition" className="min-w-0">
          {revision.status === 'draft' ? (
            <LineEditor
              key={revision.id}
              initial={{ basis: revision.basis, lines: revision.lines }}
              itemId={revision.itemId}
              data={data}
              persist={(basis, lines) => saveDraft(workspace, revision.id, basis, lines, revision.note)}
            />
          ) : (
            <Issued revision={revision} data={data} />
          )}
        </TabsContent>
        <TabsContent value="structure" className="min-w-0">
          <Structure revision={revision} data={data} />
        </TabsContent>
        {item.kind === 'material' && (
          <TabsContent value="usage" className="min-w-0">
            <div className="grid gap-6">
              <Usage item={item} data={data} />
              <Discontinuation item={item} />
            </div>
          </TabsContent>
        )}
      </Tabs>
      <RecordDialog
        form={form}
        fields={fields}
        suppliers={suppliers}
        masters={masterChoices(masters, item.kind, form?.initial.links, t)}
        onClose={() => setForm(null)}
      />
    </div>
  )
}

function Issued({ revision, data }: { revision: Revision; data: Formulations }) {
  const { t } = useTranslation()
  return (
    <div className="grid gap-2">
      <p className="text-muted-foreground text-sm">
        {t('formulation.immutable')} {t('formulation.basis')}: {t(`formulation.${revision.basis}`)}
      </p>
      <div className="min-w-0 rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t('formulation.component')}</TableHead>
              <TableHead className="text-right">{t('formulation.amount')}</TableHead>
              <TableHead>{t('formulation.basis')}</TableHead>
              <TableHead>{t('formulation.source')}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {revision.lines.map((line) => (
              <TableRow key={line.id}>
                <TableCell className="whitespace-normal">{componentName(line.component, data, t)}</TableCell>
                <TableCell className="text-right tabular-nums">
                  {formatAmount(line, t('formulation.undisclosed'), t('formulation.blank'))}
                </TableCell>
                <TableCell>{t(`formulation.${line.basis}`)}</TableCell>
                <TableCell className="whitespace-normal">{line.source}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  )
}

/** Where the revisions of a material are used, with a draft that moves a user to the newest one. */
function Usage({ item, data }: { item: Item; data: Formulations }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { workspace } = useStudio()
  const [failed, setFailed] = useState(false)
  const own = new Map(data.of(item.id).map((r) => [r.id, r]))
  const newest = data.of(item.id).findLast((r) => r.status === 'issued')
  const users = [...data.revisions.values()].flatMap((user) => {
    const used = user.lines.flatMap((l) =>
      l.component.kind === 'material' && own.has(l.component.revisionId) ? [own.get(l.component.revisionId)!] : [],
    )
    const owner = data.items.get(user.itemId)
    return owner && used.length > 0 ? [{ user, owner, used }] : []
  })
  if (users.length === 0) return <p className="text-muted-foreground text-sm">{t('formulation.unused')}</p>

  return (
    <div className="grid gap-2">
      {failed && (
        <Alert variant="destructive">
          <AlertDescription>{t('formulation.failed')}</AlertDescription>
        </Alert>
      )}
      <ul className="grid max-w-3xl gap-2">
        {users.map(({ user, owner, used }) => {
          const latestOfOwner = data.of(owner.id).at(-1)?.id === user.id
          const old = newest ? used.filter((r) => r.number < newest.number) : []
          return (
            <li key={user.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-2 text-sm">
              <span className="break-all">
                <Link className="underline" to={`/${owner.kind}s/${owner.id}`}>
                  {owner.code} v{user.number}
                </Link>{' '}
                {nameOf(owner)} · {t('formulation.uses', { versions: used.map((r) => `v${r.number}`).join(', ') })}
              </span>
              {latestOfOwner && newest && old.length > 0 && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setFailed(false)
                    createSwitchDraft(workspace, owner, old.map((r) => r.id), newest.id).then(
                      () => navigate(`/${owner.kind}s/${owner.id}`),
                      () => setFailed(true),
                    )
                  }}
                >
                  {t('formulation.switch', { number: newest.number })}
                </Button>
              )}
            </li>
          )
        })}
      </ul>
    </div>
  )
}
