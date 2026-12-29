import { useLiveQuery } from 'dexie-react-hooks'
import { Download } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { useStudio } from '@/app/context'
import { Button } from '@/components/ui/button'
import { databases, type Item } from '@/lib/db/db'
import { reachedBy } from '@/lib/impact/discontinue'
import { balances, formatQuantity } from '@/lib/inventory/model'
import { toCsv } from '@/lib/io/csv'
import { download } from '@/lib/io/download'
import { nameOf } from '@/lib/names'

/** What would be affected if this material could no longer be had. */
export function Discontinuation({ item }: { item: Item }) {
  const { t } = useTranslation()
  const { workspace } = useStudio()
  const found = useLiveQuery(async () => {
    const db = databases[workspace]
    const where = { projectId: item.projectId }
    const [items, revisions, sds, sdsRevisions, labels, containers, moves] = await Promise.all([
      db.items.where(where).toArray(),
      db.revisions.where(where).toArray(),
      db.sds.where(where).toArray(),
      db.sdsRevisions.where(where).toArray(),
      db.labels.where(where).toArray(),
      db.containers.where(where).toArray(),
      db.stockMoves.where(where).toArray(),
    ])
    const rows = reachedBy(item.id, items, revisions).map((reached) => {
      const own = sds.filter((s) => s.itemId === reached.item.id)
      const issued = own.flatMap((record) => {
        const latest = sdsRevisions
          .filter((r) => r.sdsId === record.id && r.status === 'issued')
          .sort((a, b) => b.number - a.number)[0]
        return latest ? [{ id: record.id, title: record.title, number: latest.number }] : []
      })
      const sheets = new Set(sdsRevisions.filter((r) => own.some((s) => s.id === r.sdsId)).map((r) => r.id))
      return { ...reached, sds: issued, labels: labels.filter((l) => sheets.has(l.sdsRevisionId)) }
    })
    const stock = containers
      .filter((c) => c.itemId === item.id)
      .flatMap((c) => {
        const left = [...balances(moves.filter((m) => m.containerId === c.id)).values()].reduce((sum, v) => sum + v, 0n)
        return left > 0n ? [{ code: c.code, quantity: `${formatQuantity(left)} ${c.unit}` }] : []
      })
    return { rows, stock }
  }, [workspace, item.id, item.projectId])
  if (!found) return null
  const { rows, stock } = found

  const exportCsv = () =>
    download(
      toCsv([
        ['code', 'name', 'itemKind', 'route', 'sds', 'labels'].map((h) => t(`impact.column.${h}` as 'impact.column.code')),
        ...rows.map((r) => [
          r.item.code,
          nameOf(r.item),
          t(`impact.of.${r.item.kind}`),
          [...r.through, item.code].join(' → '),
          r.sds.map((s) => `${s.title} v${s.number}`).join(' / '),
          r.labels.map((l) => l.name).join(' / '),
        ]),
        [],
        ...stock.map((s) => [t('formulation.stockLeft'), s.code, s.quantity]),
      ]),
      'text/csv',
      'discontinuation.csv',
    )

  return (
    <section className="grid max-w-3xl gap-2 text-sm" aria-label={t('formulation.discontinuation')}>
      <h2 className="text-base font-semibold">{t('formulation.discontinuation')}</h2>
      <p className="text-muted-foreground">{t('formulation.discontinuationHelp')}</p>
      <p>
        {t('formulation.reached', {
          products: rows.filter((r) => r.item.kind === 'product').length,
          materials: rows.filter((r) => r.item.kind === 'material').length,
        })}
      </p>
      <ul className="grid gap-2">
        {rows.map((r) => (
          <li key={r.item.id} className="grid gap-1 rounded-lg border p-2 break-all">
            <span>
              <Link className="underline" to={`/${r.item.kind}s/${r.item.id}`}>
                {r.item.code} {nameOf(r.item)}
              </Link>{' '}
              · v{r.revision.number} · {[...r.through, item.code].join(' → ')}
            </span>
            {r.sds.length > 0 && (
              <span className="flex flex-wrap gap-2">
                {t('nav.sds')}:
                {r.sds.map((s) => (
                  <Link key={s.id} className="underline" to={`/sds/${s.id}/edit`}>
                    {s.title} v{s.number}
                  </Link>
                ))}
              </span>
            )}
            {r.labels.length > 0 && (
              <span className="flex flex-wrap gap-2">
                {t('nav.labels')}:
                {r.labels.map((l) => (
                  <Link key={l.id} className="underline" to={`/labels/${l.id}`}>
                    {l.name}
                  </Link>
                ))}
              </span>
            )}
          </li>
        ))}
      </ul>
      <p>
        {t('formulation.stockLeft')}: {stock.length === 0 ? t('formulation.noStock') : stock.map((s) => `${s.code} ${s.quantity}`).join(', ')}
      </p>
      <Button variant="outline" className="justify-self-start" disabled={rows.length === 0 && stock.length === 0} onClick={exportCsv}>
        <Download aria-hidden />
        {t('impact.csv')}
      </Button>
    </section>
  )
}
