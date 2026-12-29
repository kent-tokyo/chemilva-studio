import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { Command, CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command'
import { languages } from '@/i18n'
import { useMasterList } from '@/features/masters/useMasters'
import { selectProject, setLanguage } from '@/lib/db/repo'
import { useStudio } from './context'

export function CommandMenu({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const { workspace, projects, createProject } = useStudio()

  const masters = useMasterList()

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() === 'k' && (event.metaKey || event.ctrlKey)) {
        event.preventDefault()
        onOpenChange(!open)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onOpenChange])

  const run = (action: () => unknown) => () => {
    onOpenChange(false)
    action()
  }

  return (
    <CommandDialog open={open} onOpenChange={onOpenChange} title={t('command.title')} description={t('command.description')}>
      <Command>
        <CommandInput placeholder={t('command.placeholder')} />
        <CommandList>
          <CommandEmpty>{t('command.empty')}</CommandEmpty>
          <CommandGroup heading={t('command.pages')}>
            <CommandItem onSelect={run(() => navigate('/'))}>{t('nav.home')}</CommandItem>
            <CommandItem onSelect={run(() => navigate('/substances'))}>{t('nav.substances')}</CommandItem>
            {(['suppliers', 'materials', 'products', 'masters', 'sds', 'ghs'] as const).map((page) => (
              <CommandItem key={page} onSelect={run(() => navigate(`/${page}`))}>
                {t(`nav.${page}`)}
              </CommandItem>
            ))}
            {masters.map((master) => (
              <CommandItem
                key={master.id}
                value={`${master.name} ${master.id}`}
                keywords={[master.name]}
                onSelect={run(() => navigate(`/masters/${master.id}`))}
              >
                {t('nav.masters')}: {master.name}
              </CommandItem>
            ))}
            <CommandItem onSelect={run(() => navigate('/regulations'))}>{t('nav.regulations')}</CommandItem>
            <CommandItem onSelect={run(() => navigate('/regulations/datasets'))}>{t('nav.datasets')}</CommandItem>
            <CommandItem onSelect={run(() => navigate('/impact'))}>{t('nav.impact')}</CommandItem>
            <CommandItem onSelect={run(() => navigate('/customer-lists'))}>{t('nav.customerLists')}</CommandItem>
            <CommandItem onSelect={run(() => navigate('/trade'))}>{t('nav.trade')}</CommandItem>
            <CommandItem onSelect={run(() => navigate('/transport'))}>{t('nav.transport')}</CommandItem>
            <CommandItem onSelect={run(() => navigate('/inventory'))}>{t('nav.inventory')}</CommandItem>
            <CommandItem onSelect={run(() => navigate('/safety'))}>{t('nav.safety')}</CommandItem>
            <CommandItem onSelect={run(() => navigate('/imports'))}>{t('nav.imports')}</CommandItem>
            <CommandItem onSelect={run(() => navigate('/settings'))}>{t('nav.settings')}</CommandItem>
          </CommandGroup>
          <CommandGroup heading={t('command.actions')}>
            <CommandItem onSelect={run(createProject)}>{t('project.create')}</CommandItem>
            {languages.map((l) => (
              <CommandItem
                key={l.code}
                value={`language ${l.label}`}
                onSelect={run(() => {
                  void i18n.changeLanguage(l.code)
                  void setLanguage(l.code).catch(() => undefined)
                })}
              >
                {t('command.language')}: {l.label}
              </CommandItem>
            ))}
          </CommandGroup>
          {projects.length > 0 && (
            <CommandGroup heading={t('command.projects')}>
              {projects.map((project) => (
                <CommandItem
                  key={project.id}
                  value={`${project.name} ${project.id}`}
                  keywords={[project.name]}
                  onSelect={run(() => selectProject(workspace, project.id).catch(() => undefined))}
                >
                  {project.name}
                </CommandItem>
              ))}
            </CommandGroup>
          )}
        </CommandList>
      </Command>
    </CommandDialog>
  )
}
