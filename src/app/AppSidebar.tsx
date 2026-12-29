import {
  ClipboardList,
  Factory, Atom, HardHat, Warehouse, Forklift, Ship, Contact, Library, TriangleAlert, Boxes, ChevronsUpDown, Database, FileText, Package, Truck, FlaskConical, FolderKanban, FolderPlus, Inbox, Tag, ListChecks, Rows3, Scale, Settings } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link, useLocation } from 'react-router'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  useSidebar,
} from '@/components/ui/sidebar'
import { useMasterList } from '@/features/masters/useMasters'
import { selectProject } from '@/lib/db/repo'
import { useStudio } from './context'

export function AppSidebar() {
  const { t } = useTranslation()
  const { pathname } = useLocation()
  const { setOpenMobile } = useSidebar()
  const { workspace, projects, active, createProject, renameProject } = useStudio()
  const masters = useMasterList()
  const items = [
    { to: '/', label: t('nav.home'), icon: FolderKanban },
    { to: '/substances', label: t('nav.substances'), icon: Atom },
    { to: '/suppliers', label: t('nav.suppliers'), icon: Truck },
    { to: '/materials', label: t('nav.materials'), icon: Boxes },
    { to: '/products', label: t('nav.products'), icon: Package },
    { to: '/masters', label: t('nav.masters'), icon: Rows3 },
    { to: '/sds', label: t('nav.sds'), icon: FileText },
    { to: '/sds/inbox', label: t('nav.received'), icon: Inbox },
    { to: '/labels', label: t('nav.labels'), icon: Tag },
    { to: '/regulations', label: t('nav.regulations'), icon: Scale },
    { to: '/regulations/datasets', label: t('nav.datasets'), icon: Library },
    { to: '/impact', label: t('nav.impact'), icon: TriangleAlert },
    { to: '/customer-lists', label: t('nav.customerLists'), icon: Contact },
    { to: '/trade', label: t('nav.trade'), icon: Ship },
    { to: '/transport', label: t('nav.transport'), icon: Forklift },
    { to: '/inventory', label: t('nav.inventory'), icon: Warehouse },
    { to: '/safety', label: t('nav.safety'), icon: HardHat },
    { to: '/reports/contents', label: t('nav.contents'), icon: ClipboardList },
    { to: '/reports/prtr', label: t('nav.prtr'), icon: Factory },
    { to: '/imports', label: t('nav.imports'), icon: ListChecks },
    { to: '/ghs', label: t('nav.ghs'), icon: Database },
    { to: '/settings', label: t('nav.settings'), icon: Settings },
  ]

  return (
    <Sidebar>
      <SidebarHeader>
        <div className="flex items-center gap-2 px-2 py-1 font-semibold">
          <FlaskConical className="size-5" aria-hidden />
          Chemilva Studio
        </div>
        <span className="text-muted-foreground px-2 text-xs">{t('nav.project')}</span>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" className="w-full justify-between" data-testid="project-switcher">
              <span className="truncate">{active?.name ?? t('nav.noProject')}</span>
              <ChevronsUpDown aria-hidden />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-60">
            {projects.map((project) => (
              <DropdownMenuItem
                key={project.id}
                onSelect={() => void selectProject(workspace, project.id).catch(() => undefined)}
              >
                <span className="truncate">{project.name}</span>
              </DropdownMenuItem>
            ))}
            {projects.length > 0 && <DropdownMenuSeparator />}
            <DropdownMenuItem onSelect={createProject}>
              <FolderPlus aria-hidden />
              {t('project.create')}
            </DropdownMenuItem>
            {active && <DropdownMenuItem onSelect={() => renameProject(active)}>{t('project.rename')}</DropdownMenuItem>}
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel>{t('nav.menu')}</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {items.map((item) => (
                <SidebarMenuItem key={item.to}>
                  <SidebarMenuButton asChild isActive={
                    item.to === '/' ? pathname === '/' : pathname.startsWith(item.to) && !(item.to === '/sds' && pathname.startsWith('/sds/inbox')) && !(item.to === '/regulations' && pathname.startsWith('/regulations/datasets'))
                  }>
                    <Link to={item.to} onClick={() => setOpenMobile(false)}>
                      <item.icon aria-hidden />
                      {item.label}
                    </Link>
                  </SidebarMenuButton>
                  {item.to === '/masters' && masters.length > 0 && (
                    <SidebarMenuSub>
                      {masters.map((master) => (
                        <SidebarMenuSubItem key={master.id}>
                          <SidebarMenuSubButton asChild isActive={pathname === `/masters/${master.id}`}>
                            <Link to={`/masters/${master.id}`} onClick={() => setOpenMobile(false)}>
                              <span className="truncate">{master.name}</span>
                            </Link>
                          </SidebarMenuSubButton>
                        </SidebarMenuSubItem>
                      ))}
                    </SidebarMenuSub>
                  )}
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
    </Sidebar>
  )
}
