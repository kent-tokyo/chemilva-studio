import { FileText } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { Button } from '@/components/ui/button'
import type { Stock } from './useStock'

export function SdsLink({ stock, itemId, revisionId }: { stock: Stock; itemId: string; revisionId: string }) {
  const { t } = useTranslation()
  const found = stock.sdsFor(itemId, revisionId)
  if (!found) return <span className="text-muted-foreground">{t('inventory.noSds')}</span>
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <Button asChild variant="outline" size="sm">
        <Link to={`/sds/${found.sdsId}/print/${found.id}`}>
          <FileText aria-hidden />
          {t(found.status === 'issued' ? 'inventory.openSds' : 'inventory.openDraftSds')}
        </Link>
      </Button>
      {found.otherVersion && <span className="text-destructive">{t('inventory.otherVersion')}</span>}
    </span>
  )
}
