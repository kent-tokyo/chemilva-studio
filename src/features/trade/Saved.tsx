import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { useStudio } from '@/app/context'
import { Button } from '@/components/ui/button'
import { Text } from '@/features/sds/fields'
import { databases } from '@/lib/db/db'
import { saveTradeReview } from '@/lib/db/reviews'
import type { ReviewKind } from '@/lib/trade/schema'

/** The memo and the button that keeps an answer as a report. */
export function Keep({
  kind,
  title,
  input,
  output,
  disabled,
  memoRequired,
}: {
  kind: ReviewKind
  title: string
  input: unknown
  output: unknown
  disabled?: boolean
  memoRequired?: boolean
}) {
  const { t } = useTranslation()
  const { workspace, active } = useStudio()
  const [memo, setMemo] = useState('')
  const [saved, setSaved] = useState('')
  const [failed, setFailed] = useState(false)
  if (!active) return <p>{t('trade.needProjectToSave')}</p>
  const save = async () => {
    setFailed(false)
    try {
      setSaved(await saveTradeReview(workspace, { projectId: active.id, kind, title, input, output, memo: memo.trim() }))
    } catch {
      setFailed(true)
    }
  }
  return (
    <div className="grid max-w-xl gap-2">
      <Text id={`memo-${kind}`} multiline label={t(memoRequired ? 'trade.reason' : 'trade.memo')} value={memo} onChange={setMemo} />
      <Button className="justify-self-start" disabled={disabled || (memoRequired && !memo.trim())} onClick={() => void save()}>
        {t('trade.keep')}
      </Button>
      {failed && <p className="text-destructive">{t('formulation.failed')}</p>}
      {saved && (
        <Link className="underline" to={`/reviews/${saved}`}>
          {t('trade.openReport')}
        </Link>
      )}
    </div>
  )
}

export function SavedList({ kinds }: { kinds: ReviewKind[] }) {
  const { t } = useTranslation()
  const { workspace, active } = useStudio()
  const reviews = useLiveQuery(
    () => databases[workspace].tradeReviews.where('projectId').equals(active?.id ?? '').sortBy('createdAt'),
    [workspace, active?.id],
  )
  const mine = (reviews ?? []).filter((r) => kinds.includes(r.kind)).reverse()
  if (mine.length === 0) return null
  return (
    <section className="grid gap-1" aria-label={t('trade.saved')}>
      <h2 className="text-base font-semibold">{t('trade.saved')}</h2>
      <ul>
        {mine.map((r) => (
          <li key={r.id}>
            <Link className="underline" to={`/reviews/${r.id}`}>
              {r.createdAt.slice(0, 10)} · {t(`trade.kind.${r.kind}`)} · {r.title}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
