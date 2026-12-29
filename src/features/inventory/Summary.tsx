// What the home page says needs attention in the current project.
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { total, workStatus } from '@/lib/inventory/model'
import { today, useStock } from './useStock'

export function InventorySummary() {
  const { t } = useTranslation()
  const stock = useStock()
  if (!stock || (stock.containers.length === 0 && stock.works.length === 0)) return null
  const held = stock.containers.filter((c) => total(stock.stock(c.id)) > 0n)
  const rows = [
    ['expired', '/inventory', held.filter((c) => c.expiresOn && c.expiresOn < today()).length],
    ['unassessed', '/safety', stock.works.filter((w) => workStatus(w).status !== 'recorded').length],
    [
      'recheck',
      '/safety',
      stock.works.filter((w) => stock.revised(w.itemId, w.revisionId) || (w.nextReviewOn && w.nextReviewOn < today())).length,
    ],
    ['oldStock', '/inventory', held.filter((c) => stock.revised(c.itemId, c.revisionId)).length],
  ] as const
  return (
    <section className="grid gap-1 text-sm" aria-label={t('inventory.attention')}>
      <h2 className="text-base font-semibold">{t('inventory.attention')}</h2>
      <ul>
        {rows.map(([key, to, count]) => (
          <li key={key}>
            <Link className="underline" to={to}>
              {t(`inventory.summary.${key}`)}: {count}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
