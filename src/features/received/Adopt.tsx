import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { useStudio } from '@/app/context'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Field, FieldLabel } from '@/components/ui/field'
import { Choice, Text } from '@/features/sds/fields'
import { databases, type Attachment, type ReceivedDoc } from '@/lib/db/db'
import { DuplicateCode } from '@/lib/db/formulations'
import { adopt, type Operation } from '@/lib/db/received'
import { sdsCompare, type SdsChange } from '@/lib/engine/client'
import { nameOf } from '@/lib/names'
import { comparisonDocument, keyedRows, type Row } from '@/lib/received/model'

/** Earlier confirmed documents of the same product from the same supplier. */
const earlierOf = (doc: ReceivedDoc, others: ReceivedDoc[]) =>
  others
    .filter(
      (o) =>
        o.id !== doc.id &&
        o.confirmedAt &&
        o.kind === doc.kind &&
        o.supplierId === doc.supplierId &&
        o.productCode === doc.productCode &&
        (o.issuedOn || o.receivedOn) <= (doc.issuedOn || doc.receivedOn),
    )
    .sort((a, b) => (b.issuedOn || b.receivedOn).localeCompare(a.issuedOn || a.receivedOn) || b.createdAt.localeCompare(a.createdAt))

const amount = (row: Row | undefined, undisclosed: string) =>
  !row ? '—' : row.min === '' ? undisclosed : row.min === row.max ? `${row.min} %` : `${row.min}–${row.max} %`

/** Compares with an earlier version and puts the chosen changes into a material. */
export function Adopt({ doc, file, others }: { doc: ReceivedDoc; file: Attachment; others: ReceivedDoc[] }) {
  const { t } = useTranslation()
  const { workspace } = useStudio()
  const earlier = earlierOf(doc, others)
  const [chosen, setChosen] = useState('')
  const previous = earlier.find((e) => e.id === chosen) ?? earlier[0]
  const [changes, setChanges] = useState<{ json: string; changes: SdsChange[]; skipped: string[] } | null>(null)
  const [failed, setFailed] = useState<'compare' | 'adopt' | 'duplicate' | null>(null)
  const [excluded, setExcluded] = useState<string[]>([])
  const [material, setMaterial] = useState('')
  const [code, setCode] = useState(doc.productCode)
  const [busy, setBusy] = useState(false)

  const pair = previous && doc.confirmedAt
    ? JSON.stringify([
        comparisonDocument(previous.rows, previous.productName, previous.productCode),
        comparisonDocument(doc.rows, doc.productName, doc.productCode),
      ])
    : ''

  useEffect(() => {
    if (!pair) return
    let dropped = false
    const [before, after] = JSON.parse(pair) as ReturnType<typeof comparisonDocument>[]
    const skipped = [...new Set([...before!.skipped, ...after!.skipped])]
    sdsCompare(JSON.stringify(before!.document), JSON.stringify(after!.document)).then(
      (answer) => {
        if (dropped) return
        if (!answer.ok) return setFailed('compare')
        setChanges({ json: pair, changes: answer.value, skipped })
      },
      () => !dropped && setFailed('compare'),
    )
    return () => {
      dropped = true
    }
  }, [pair])

  const data = useLiveQuery(async () => {
    const db = databases[workspace]
    const [items, revisions] = await Promise.all([
      db.items.where('projectId').equals(doc.projectId).toArray(),
      db.revisions.where('projectId').equals(doc.projectId).toArray(),
    ])
    return { items, revisions }
  }, [workspace, doc.projectId])

  if (!doc.confirmedAt) return <p className="text-muted-foreground">{t('received.confirmFirst')}</p>
  if (!data) return null

  const materials = data.items.filter((i) => i.kind === 'material' && !i.archived)
  // The material this product's earlier version went into is the likely one.
  const suggested = doc.materialId ?? earlier.find((e) => e.materialId)?.materialId
  const target = material || (materials.some((m) => m.id === suggested) ? suggested! : 'new')
  const item = materials.find((m) => m.id === target)
  const hasLines = data.revisions.some((r) => r.itemId === item?.id && r.lines.length > 0)

  const now = new Map(keyedRows(doc.rows))
  const before = new Map(previous ? keyedRows(previous.rows) : [])
  const current = changes && changes.json === pair ? changes : null
  // Only what the engine reports counts as a difference; rows it cannot take are listed apart.
  const keys = current
    ? [...new Set(current.changes.flatMap((c) => (c.path.startsWith('composition.') ? [c.path.slice(12)] : [])))].filter(
        (k) => !current.skipped.includes(k),
      )
    : []
  const compared = !!previous && !!current && hasLines
  const operations: Operation[] = compared
    ? [
        ...keys.map((key): Operation => ({ key, kind: !before.has(key) ? 'add' : !now.has(key) ? 'remove' : 'change', row: now.get(key) })),
        ...current.skipped.map((key): Operation => ({ key, kind: !before.has(key) ? 'add' : !now.has(key) ? 'remove' : 'change', row: now.get(key) })),
      ]
    : [...now].map(([key, row]): Operation => ({ key, kind: 'add', row }))
  const ready = !previous || !!current
  const picked = operations.filter((o) => !excluded.includes(o.key))

  const run = async () => {
    setFailed(null)
    setBusy(true)
    try {
      await adopt(
        workspace,
        doc,
        item ? { item } : { code: code.trim(), name: doc.productName },
        picked,
        `${file.name} (${doc.issuedOn || doc.receivedOn})`,
      )
    } catch (error) {
      setFailed(error instanceof DuplicateCode ? 'duplicate' : 'adopt')
    } finally {
      setBusy(false)
    }
  }

  const adopted = data.items.find((i) => i.id === doc.materialId)
  // Whatever contains the material, and whatever contains that in turn.
  const reached = new Set(adopted ? [adopted.id] : [])
  for (let size = 0; size !== reached.size; ) {
    size = reached.size
    const revisionIds = new Set(data.revisions.filter((r) => reached.has(r.itemId)).map((r) => r.id))
    for (const r of data.revisions) {
      if (r.lines.some((l) => l.component.kind === 'material' && revisionIds.has(l.component.revisionId))) reached.add(r.itemId)
    }
  }
  const affected = data.items.filter((i) => i.id !== adopted?.id && reached.has(i.id))

  return (
    <section className="grid gap-3" aria-label={t('received.adoptTitle')}>
      <h2 className="text-base font-semibold">{t('received.adoptTitle')}</h2>
      {earlier.length === 0 ? (
        <p>{t('received.noEarlier')}</p>
      ) : (
        <Choice
          id="earlier"
          label={t('received.compareWith')}
          value={previous!.id}
          onChange={(v) => {
            setChosen(v)
            setExcluded([])
          }}
          options={earlier.map((e) => [e.id, `${e.issuedOn || e.receivedOn} ${e.productName}`])}
        />
      )}
      {current && (
        <div className="grid gap-1" data-testid="changes">
          {current.changes.length === 0 && <p>{t('received.noChanges')}</p>}
          {current.changes
            .filter((c) => !current.skipped.includes(c.path.slice(12)))
            .map((c, i) => (
              <p key={i} className="rounded-lg border p-2 break-all">
                {t(`received.change_${c.code}`, { defaultValue: c.code })}: {c.old ?? '—'} → {c.new ?? '—'}
              </p>
            ))}
          {current.skipped.map((key) => (
            <p key={key} className="rounded-lg border p-2 break-all">
              {t('received.notComparable')}: {(now.get(key) ?? before.get(key))?.name || key} {amount(before.get(key), t('received.undisclosed'))} → {amount(now.get(key), t('received.undisclosed'))}
            </p>
          ))}
        </div>
      )}
      <Choice
        id="material"
        label={t('received.material')}
        value={target}
        onChange={setMaterial}
        options={[['new', t('received.newMaterial')], ...materials.map((m): [string, string] => [m.id, `${m.code} ${nameOf(m)}`])]}
      />
      {target === 'new' && <Text id="material-code" label={t('formulation.code')} value={code} onChange={setCode} />}
      <fieldset className="grid gap-1">
        <legend className="pb-1 font-medium">{t(compared ? 'received.chooseChanges' : 'received.chooseRows')}</legend>
        {operations.map((o) => (
          <Field key={o.key} orientation="horizontal">
            <Checkbox
              id={`op-${o.key}`}
              checked={!excluded.includes(o.key)}
              onCheckedChange={(on) => setExcluded((x) => (on ? x.filter((k) => k !== o.key) : [...x, o.key]))}
            />
            <FieldLabel htmlFor={`op-${o.key}`} className="break-all">
              {t(`received.op_${o.kind}`)}: {(o.row ?? before.get(o.key))?.name || o.key} {amount(o.row, t('received.undisclosed'))}
            </FieldLabel>
          </Field>
        ))}
      </fieldset>
      {failed && (
        <Alert variant="destructive">
          <AlertDescription>{t(`received.failed_${failed}`)}</AlertDescription>
        </Alert>
      )}
      <Button
        className="justify-self-start"
        disabled={busy || !ready || picked.length === 0 || (target === 'new' && !code.trim())}
        onClick={() => void run()}
      >
        {t('received.adopt')}
      </Button>
      {adopted && doc.adoptedRevisionId && (
        <Alert>
          <AlertDescription className="grid gap-1">
            <p>
              {t('received.adopted')}{' '}
              <Link className="underline" to={`/materials/${adopted.id}`}>
                {adopted.code} {nameOf(adopted)}
              </Link>
            </p>
            <p className="font-medium">{t('received.affected')}</p>
            {affected.length === 0 ? (
              <p>{t('received.noneAffected')}</p>
            ) : (
              <ul>
                {affected.map((p) => (
                  <li key={p.id}>
                    <Link className="underline" to={`/${p.kind}s/${p.id}`}>
                      {p.code} {nameOf(p)}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </AlertDescription>
        </Alert>
      )}
    </section>
  )
}
