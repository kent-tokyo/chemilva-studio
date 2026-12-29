import { useTranslation } from 'react-i18next'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Spinner } from '@/components/ui/spinner'

export function LawsNotice({ status, retry }: { status: 'loading' | 'failed' | 'ready'; retry: () => void }) {
  const { t } = useTranslation()
  if (status === 'ready') return null
  if (status === 'loading') {
    return (
      <p className="text-muted-foreground flex items-center gap-2 text-sm">
        <Spinner />
        {t('search.loadingLaws')}
      </p>
    )
  }
  return (
    <Alert variant="destructive">
      <AlertDescription className="grid gap-2">
        {t('search.lawsFailed')}
        <Button variant="outline" size="sm" className="justify-self-start" onClick={retry}>
          {t('common.retry')}
        </Button>
      </AlertDescription>
    </Alert>
  )
}
