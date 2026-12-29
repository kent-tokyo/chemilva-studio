import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useParams } from 'react-router'
import { useStudio } from '@/app/context'
import { Button } from '@/components/ui/button'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { qrPath } from '@/features/labels/graphics'
import { Choice, Text } from '@/features/sds/fields'
import type { Container } from '@/lib/db/db'
import { move, StockError } from '@/lib/db/inventory'
import { formatQuantity, total, units, type MoveKind, type Unit } from '@/lib/inventory/model'
import { SdsLink } from './SdsLink'
import { useStock, type Stock } from './useStock'

const kinds = ['in', 'out', 'move', 'adjust'] as const

export function ContainerPage() {
  const { t, i18n } = useTranslation()
  const { id = '' } = useParams()
  const stock = useStock()
  if (!stock) return <p>{t('common.loading')}</p>
  const container = stock.containers.find((c) => c.id === id)
  if (!container) return <p>{t('inventory.notFound')}</p>
  const at = stock.stock(container.id)
  const history = stock.moves.filter((m) => m.containerId === container.id).reverse()
  const qr = qrPath(container.code)
  return (
    <div className="grid max-w-4xl min-w-0 gap-4 text-sm">
      <h1 className="text-xl font-semibold break-words">
        {container.code} · {stock.productName(container.itemId, container.revisionId)}
      </h1>
      <SdsLink stock={stock} itemId={container.itemId} revisionId={container.revisionId} />
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
        <dt>{t('inventory.lot')}</dt>
        <dd>{container.lot || '—'}</dd>
        <dt>{t('inventory.expiry')}</dt>
        <dd>{container.expiresOn || '—'}</dd>
        <dt>{t('inventory.total')}</dt>
        <dd className="tabular-nums" data-testid="total">
          {formatQuantity(total(at))} {container.unit}
        </dd>
        {[...at]
          .filter(([, v]) => v !== 0n)
          .map(([location, value]) => (
            <div key={location} className="contents">
              <dt>{stock.locationName(location)}</dt>
              <dd className="tabular-nums">
                {formatQuantity(value)} {container.unit}
              </dd>
            </div>
          ))}
      </dl>
      <MoveForm stock={stock} container={container} />
      <section className="grid min-w-0 gap-1">
        <h2 className="text-base font-semibold">{t('inventory.history')}</h2>
        <div className="min-w-0 rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t('inventory.when')}</TableHead>
                <TableHead>{t('inventory.kindLabel')}</TableHead>
                <TableHead className="text-right">{t('inventory.quantity')}</TableHead>
                <TableHead>{t('inventory.from')}</TableHead>
                <TableHead>{t('inventory.to')}</TableHead>
                <TableHead>{t('inventory.note')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {history.map((m) => (
                <TableRow key={m.id}>
                  <TableCell>{m.on ?? new Date(m.at).toLocaleString(i18n.language)}</TableCell>
                  <TableCell>{t(`inventory.kind.${m.kind}`)}</TableCell>
                  <TableCell className="text-right tabular-nums">
                    {m.quantity} {container.unit}
                  </TableCell>
                  <TableCell>{m.from && stock.locationName(m.from)}</TableCell>
                  <TableCell>{m.to && stock.locationName(m.to)}</TableCell>
                  <TableCell className="whitespace-normal">{m.note}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </section>
      {qr && (
        <figure className="grid justify-items-start gap-1">
          <svg viewBox={`-4 -4 ${qr.size + 8} ${qr.size + 8}`} className="size-32 bg-white" role="img" aria-label={t('inventory.qr', { code: container.code })}>
            <path d={qr.path} fill="#000" />
          </svg>
          <figcaption>{container.code}</figcaption>
        </figure>
      )}
    </div>
  )
}

function MoveForm({ stock, container }: { stock: Stock; container: Container }) {
  const { t } = useTranslation()
  const { workspace } = useStudio()
  const [kind, setKind] = useState<MoveKind>('in')
  const [quantity, setQuantity] = useState('')
  const [unit, setUnit] = useState<Unit>(container.unit)
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [note, setNote] = useState('')
  const [on, setOn] = useState('')
  const [problem, setProblem] = useState('')
  const [busy, setBusy] = useState(false)
  // One number per filled form: pressing twice books once.
  const [requestId, setRequestId] = useState(() => crypto.randomUUID())
  const options = stock.locations.map((l): [string, string] => [l.id, stock.locationName(l.id)])
  const submit = async () => {
    setProblem('')
    setBusy(true)
    try {
      await move(workspace, { containerId: container.id, requestId, kind, quantity, unit, from, to, note, on })
      setRequestId(crypto.randomUUID())
      setQuantity('')
      setNote('')
    } catch (error) {
      setProblem(t(error instanceof StockError ? `inventory.error.${error.code}` : 'formulation.failed'))
    } finally {
      setBusy(false)
    }
  }
  if (options.length === 0) return <p>{t('inventory.needLocation')}</p>
  return (
    <form
      className="grid gap-3 rounded-lg border p-3 sm:grid-cols-2"
      aria-label={t('inventory.book')}
      onSubmit={(e) => {
        e.preventDefault()
        void submit()
      }}
    >
      <Choice id="kind" label={t('inventory.kindLabel')} value={kind} onChange={(v) => setKind(v as MoveKind)} options={kinds.map((k) => [k, t(`inventory.kind.${k}`)])} />
      <div className="grid grid-cols-[1fr_6rem] gap-2">
        <Text id="move-quantity" label={t(kind === 'adjust' ? 'inventory.counted' : 'inventory.quantity')} value={quantity} onChange={setQuantity} />
        <Choice id="move-unit" label={t('inventory.unit')} value={unit} onChange={(v) => setUnit(v as Unit)} options={units.map((u) => [u, u])} />
      </div>
      {(kind === 'out' || kind === 'move') && <Choice id="from" label={t('inventory.from')} value={from} onChange={setFrom} options={options} />}
      {kind !== 'out' && <Choice id="to" label={kind === 'adjust' ? t('inventory.location') : t('inventory.to')} value={to} onChange={setTo} options={options} />}
      <Text id="move-on" type="date" label={t('inventory.movedOn')} value={on} onChange={setOn} />
      <Text id="move-note" label={t('inventory.note')} value={note} onChange={setNote} />
      <div className="grid content-end justify-items-start gap-1">
        {problem && (
          <p role="alert" className="text-destructive">
            {problem}
          </p>
        )}
        <Button type="submit" disabled={busy}>
          {t('inventory.book')}
        </Button>
      </div>
    </form>
  )
}
