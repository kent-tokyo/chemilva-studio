import { FolderPlus } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useStudio } from '@/app/context'
import { Button } from '@/components/ui/button'

export function NeedProject() {
  const { t } = useTranslation()
  const { createProject } = useStudio()
  return (
    <div className="grid justify-items-start gap-2 text-sm">
      <p>{t('formulation.needProject')}</p>
      <Button variant="outline" onClick={createProject}>
        <FolderPlus aria-hidden />
        {t('project.create')}
      </Button>
    </div>
  )
}
