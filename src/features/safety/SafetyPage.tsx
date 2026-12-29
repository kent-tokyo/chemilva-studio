import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { useStudio } from '@/app/context'
import { NeedProject } from '@/components/shared/NeedProject'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { SdsLink } from '@/features/inventory/SdsLink'
import { today, useStock } from '@/features/inventory/useStock'
import { workStatus } from '@/lib/inventory/model'

export function SafetyPage() {
  const { t } = useTranslation()
  const { active } = useStudio()
  const stock = useStock()
  if (!active) return <NeedProject />
  if (!stock) return <p>{t('common.loading')}</p>
  return (
    <div className="grid min-w-0 gap-4 text-sm">
      <h1 className="text-xl font-semibold">{t('nav.safety')}</h1>
      <Alert>
        <AlertDescription>{t('safety.scope')}</AlertDescription>
      </Alert>
      <Button asChild className="justify-self-start">
        <Link to="/safety/new">{t('safety.new')}</Link>
      </Button>
      <ul className="grid gap-2" aria-label={t('safety.works')}>
        {stock.works.length === 0 && <li className="text-muted-foreground">{t('safety.none')}</li>}
        {[...stock.works]
          .sort((a, b) => a.title.localeCompare(b.title))
          .map((w) => {
            const { status } = workStatus(w)
            return (
              <li key={w.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border p-3">
                <Link className="font-medium break-all underline" to={`/safety/${w.id}`}>
                  {w.title}
                </Link>
                <span>{stock.productName(w.itemId, w.revisionId)}</span>
                <Badge variant={status === 'recorded' ? 'outline' : 'destructive'}>{t(`safety.status.${status}`)}</Badge>
                {stock.revised(w.itemId, w.revisionId) && <Badge variant="destructive">{t('safety.revised')}</Badge>}
                {w.nextReviewOn && w.nextReviewOn < today() && <Badge variant="destructive">{t('safety.overdue')}</Badge>}
                <SdsLink stock={stock} itemId={w.itemId} revisionId={w.revisionId} />
              </li>
            )
          })}
      </ul>
    </div>
  )
}
