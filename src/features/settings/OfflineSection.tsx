import { useTranslation } from 'react-i18next'
import { usePwa } from '@/lib/pwa/register'

export function OfflineSection() {
  const { t } = useTranslation()
  const { offlineReady } = usePwa()
  return (
    <section className="grid gap-1" aria-labelledby="offline-title">
      <h2 id="offline-title" className="text-base font-semibold">
        {t('pwa.offlineTitle')}
      </h2>
      <p role="status">{t(offlineReady ? 'pwa.offlineReady' : 'pwa.offlineNotReady')}</p>
      <p className="text-muted-foreground text-sm">{t('pwa.offlineHelp')}</p>
      <a className="text-sm underline" href="/third-party-licenses.txt" target="_blank" rel="noreferrer">
        {t('pwa.licences')}
      </a>
    </section>
  )
}
