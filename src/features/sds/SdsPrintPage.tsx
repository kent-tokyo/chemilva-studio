import { useLiveQuery } from 'dexie-react-hooks'
import { ArrowLeft, Printer } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link, useParams } from 'react-router'
import { useStudio } from '@/app/context'
import { Button } from '@/components/ui/button'
import { databases } from '@/lib/db/db'
import { SdsSheet } from './SdsSheet'

export function SdsPrintPage() {
  const { t } = useTranslation()
  const { id = '', revisionId = '' } = useParams()
  const { workspace } = useStudio()
  const revision = useLiveQuery(async () => (await databases[workspace].sdsRevisions.get(revisionId)) ?? null, [workspace, revisionId])
  if (revision === undefined) return <p>{t('common.loading')}</p>
  if (!revision || revision.sdsId !== id) return <Link to="/sds">{t('sds.notFound')}</Link>

  return (
    <div className="grid justify-items-center gap-4">
      <div className="flex w-full flex-wrap items-center gap-3 print:hidden">
        <Button variant="outline" size="sm" asChild>
          <Link to={`/sds/${id}/edit`}>
            <ArrowLeft aria-hidden />
            {t('sds.back')}
          </Link>
        </Button>
        {/* Every font has to be there before the browser lays out the pages. */}
        <Button size="sm" onClick={() => void document.fonts.ready.then(() => window.print())}>
          <Printer aria-hidden />
          {t('sds.print')}
        </Button>
        <span className="text-muted-foreground text-sm">{t('sds.printHelp')}</span>
      </div>
      <div className="w-full max-w-[210mm] rounded-lg border bg-white p-[6mm] print:max-w-none print:border-0 print:p-0">
        <SdsSheet document={revision.document} status={revision.status} logo={revision.logo} reason={revision.reason} />
      </div>
    </div>
  )
}
