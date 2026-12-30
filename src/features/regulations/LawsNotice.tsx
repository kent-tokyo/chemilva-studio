import { useTranslation } from 'react-i18next'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Spinner } from '@/components/ui/spinner'

export function LawsNotice({ status, retry }: { status: 'loading' | 'failed' | 'ready'; retry: () => void }) {
  const { t } = useTranslation()
  if (status !== 'failed') {
    // The line stays when the lists are in, so that what is below does not move under a click.
    return (
      <p className="text-muted-foreground flex min-h-5 items-center gap-2 text-sm">
        {status === 'loading' && (
          <>
            <Spinner />
            {t('search.loadingLaws')}
          </>
        )}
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
