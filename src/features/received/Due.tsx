import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { useStudio } from '@/app/context'
import { Choice } from '@/features/sds/fields'
import { today } from '@/features/sds/download'
import { databases } from '@/lib/db/db'

/** Received documents whose review date is near or past. */
export function Due() {
  const { t } = useTranslation()
  const { workspace, active } = useStudio()
  const [days, setDays] = useState('30')
  const docs = useLiveQuery(
    () => databases[workspace].received.where('projectId').equals(active?.id ?? '').toArray(),
    [workspace, active?.id],
  )
  if (!docs?.some((d) => d.reviewBy)) return null
  const limit = new Date(`${today()}T00:00:00Z`)
  limit.setUTCDate(limit.getUTCDate() + Number(days))
  const until = limit.toISOString().slice(0, 10)
  const due = docs
    .filter((d) => d.reviewBy && (days === '0' ? d.reviewBy < today() : d.reviewBy <= until))
    .sort((a, b) => a.reviewBy.localeCompare(b.reviewBy))

  return (
    <section className="grid max-w-3xl gap-2 text-sm" aria-label={t('received.due')}>
      <h2 className="text-base font-semibold">{t('received.due')}</h2>
      <div className="w-56">
        <Choice
          id="due-within"
          label={t('received.dueWithin')}
          value={days}
          onChange={setDays}
          options={[
            ['0', t('received.overdueOnly')],
            ['30', t('received.days', { number: 30 })],
            ['90', t('received.days', { number: 90 })],
          ]}
        />
      </div>
      {due.length === 0 && <p>{t('received.noneDue')}</p>}
      <ul className="grid gap-1">
        {due.map((d) => (
          <li key={d.id} className="flex flex-wrap justify-between gap-2 rounded-lg border p-2">
            <Link className="underline break-all" to={`/sds/inbox/${d.id}`}>
              {d.productCode} {d.productName}
            </Link>
            <span className={d.reviewBy < today() ? 'text-destructive' : undefined}>{d.reviewBy}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}
