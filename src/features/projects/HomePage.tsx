import { InventorySummary } from '@/features/inventory/Summary'
import { ImpactSummary } from '@/features/impact/ImpactSummary'
import { Due } from '@/features/received/Due'
import { FolderPlus, MoreHorizontal } from 'lucide-react'
import { useCallback, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { useStudio } from '@/app/context'
import { DataTable, type Column } from '@/components/shared/DataTable'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from '@/components/ui/empty'
import type { Project } from '@/lib/db/db'
import { openSample, selectProject } from '@/lib/db/repo'

const rowId = (p: Project) => p.id
const rowName = (p: Project) => p.name

export function HomePage() {
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const { workspace, projects, active, createProject, renameProject } = useStudio()
  const select = useCallback(
    (id: string) => void selectProject(workspace, id).catch(() => undefined),
    [workspace],
  )

  const columns = useMemo<Column<Project>[]>(() => {
    const date = new Intl.DateTimeFormat(i18n.language, { dateStyle: 'medium', timeStyle: 'short' })
    const dated = (id: 'createdAt' | 'updatedAt', label: string): Column<Project> => ({
      id,
      label,
      value: (p) => p[id],
      cell: (p) => <span className="tabular-nums">{date.format(new Date(p[id]))}</span>,
      // The date gives way to the name on a phone.
      className: 'max-sm:hidden',
    })
    return [
      {
        id: 'name',
        label: t('project.name'),
        fixed: true,
        value: rowName,
        cell: (p) => (
          <div className="flex min-w-40 flex-wrap items-center gap-2 whitespace-normal">
            <Button
              variant="link"
              className="h-auto min-w-0 shrink justify-start p-0 text-left break-all whitespace-normal"
              onClick={() => select(p.id)}
            >
              {p.name}
            </Button>
            {p.id === active?.id && <Badge variant="secondary">{t('home.current')}</Badge>}
          </div>
        ),
      },
      dated('updatedAt', t('home.updated')),
      { ...dated('createdAt', t('home.created')), hidden: true },
    ]
  }, [t, i18n.language, active?.id, select])

  const rowActions = useCallback(
    (p: Project) => (
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" aria-label={t('table.rowMenu', { name: p.name })}>
            <MoreHorizontal aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-auto">
          <DropdownMenuItem onSelect={() => select(p.id)}>{t('home.select')}</DropdownMenuItem>
          <DropdownMenuItem onSelect={() => renameProject(p)}>{t('project.rename')}</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    ),
    [t, select, renameProject],
  )

  if (projects.length === 0) {
    return (
      <Empty>
        <EmptyHeader>
          <h1>
            <EmptyTitle>{t('home.emptyTitle')}</EmptyTitle>
          </h1>
          <EmptyDescription>{t('home.emptyText')}</EmptyDescription>
        </EmptyHeader>
        <EmptyContent className="flex-row flex-wrap justify-center">
          <Button onClick={createProject}>
            <FolderPlus aria-hidden />
            {t('project.create')}
          </Button>
          <Button variant="outline" onClick={() => void navigate('/settings#backup')}>
            {t('home.restore')}
          </Button>
          {workspace === 'real' && (
            <Button variant="ghost" onClick={() => void openSample(t('sample.name')).catch(() => undefined)}>
              {t('home.sample')}
            </Button>
          )}
        </EmptyContent>
      </Empty>
    )
  }

  return (
    <section className="grid min-w-0 gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-semibold">{t('home.title')}</h1>
        <Button onClick={createProject}>
          <FolderPlus aria-hidden />
          {t('project.create')}
        </Button>
      </div>
      <DataTable
        data={projects}
        columns={columns}
        rowId={rowId}
        rowName={rowName}
        rowActions={rowActions}
        initialSort={[{ id: 'updatedAt', desc: true }]}
      />
      <ImpactSummary />
      <Due />
      <InventorySummary />
    </section>
  )
}
