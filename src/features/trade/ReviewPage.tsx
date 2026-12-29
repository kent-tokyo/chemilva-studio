import { useLiveQuery } from 'dexie-react-hooks'
import { Printer } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useParams } from 'react-router'
import { useStudio } from '@/app/context'
import { Button } from '@/components/ui/button'
import { databases, type TradeReview } from '@/lib/db/db'
import { outputSchemas } from '@/lib/trade/schema'
import { BasisNote, RoadView, SectionCheckView, SegregationView, UnRows } from './views'

export function ReviewPage() {
  const { t } = useTranslation()
  const { id = '' } = useParams()
  const { workspace } = useStudio()
  const found = useLiveQuery(async () => ({ review: await databases[workspace].tradeReviews.get(id) }), [workspace, id])
  if (!found) return <p>{t('common.loading')}</p>
  if (!found.review) return <p>{t('trade.notFound')}</p>
  return <Report review={found.review} />
}

function Body({ review }: { review: TradeReview }) {
  const { t } = useTranslation()
  const raw: unknown = JSON.parse(review.output)
  if (review.kind === 'hs') {
    const output = outputSchemas.hs.parse(raw)
    return (
      <>
        <p>
          {t('trade.adopt')}: <strong>{output.adopted.code}</strong> {output.adopted.name}
        </p>
        <ul aria-label={t('trade.comparison')}>
          {output.compared.map((c) => (
            <li key={c.code}>
              {c.code} {c.name}
            </li>
          ))}
        </ul>
        <BasisNote basis={output.basis} />
      </>
    )
  }
  if (review.kind === 'us49') {
    const output = outputSchemas.us49.parse(raw)
    return (
      <>
        <UnRows rows={output.lookups} />
        <SegregationView report={output.segregation} />
      </>
    )
  }
  if (review.kind === 'sds14') return <SectionCheckView check={outputSchemas.sds14.parse(raw)} />
  return <RoadView report={outputSchemas.road.parse(raw)} />
}

function Report({ review }: { review: TradeReview }) {
  const { t } = useTranslation()
  return (
    <article className="grid max-w-4xl min-w-0 gap-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-semibold">
          {t(`trade.kind.${review.kind}`)}: {review.title}
        </h1>
        <Button variant="outline" className="print:hidden" onClick={() => window.print()}>
          <Printer aria-hidden />
          {t('trade.print')}
        </Button>
      </div>
      <p className="text-muted-foreground">
        {review.createdAt.slice(0, 10)} · {t('batch.engineVersion')} {review.engineVersion}
      </p>
      <p>{t('trade.notARuling')}</p>
      <Body review={review} />
      <h2 className="text-base font-semibold">{t('trade.input')}</h2>
      <pre className="bg-muted overflow-x-auto rounded-lg p-2 text-xs break-all whitespace-pre-wrap">
        {JSON.stringify(JSON.parse(review.input), null, 1)}
      </pre>
      <h2 className="text-base font-semibold">{t('trade.memo')}</h2>
      <p className="whitespace-pre-wrap">{review.memo || '—'}</p>
    </article>
  )
}
