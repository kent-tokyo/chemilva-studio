import { useLiveQuery } from 'dexie-react-hooks'
import { Check, CircleAlert, Search } from 'lucide-react'
import { lazy, Suspense, useCallback, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Navigate, Route, Routes, useLocation } from 'react-router'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Breadcrumb, BreadcrumbItem, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator } from '@/components/ui/breadcrumb'
import { Button } from '@/components/ui/button'
import { Separator } from '@/components/ui/separator'
import { SidebarInset, SidebarProvider, SidebarTrigger } from '@/components/ui/sidebar'
import { Toaster } from '@/components/ui/sonner'
import { Spinner } from '@/components/ui/spinner'
import { TooltipProvider } from '@/components/ui/tooltip'
import { HomePage } from '@/features/projects/HomePage'
import { ProjectDialog, type ProjectDialogState } from '@/features/projects/ProjectDialog'
import { databases, type Project, type Workspace } from '@/lib/db/db'
import { setWorkspace } from '@/lib/db/repo'
import { useSaveState } from '@/lib/db/saveState'
import { AppSidebar } from './AppSidebar'
import { CommandMenu } from './CommandMenu'
import { StudioContext, type Studio } from './context'
import { Notices } from './Notices'

// Loaded when first opened, to keep the first screen small.
const SubstancesPage = lazy(() => import('@/features/substances/SubstancesPage').then((m) => ({ default: m.SubstancesPage })))
const RegulationsPage = lazy(() => import('@/features/regulations/RegulationsPage').then((m) => ({ default: m.RegulationsPage })))
const ImportsPage = lazy(() => import('@/features/imports/ImportsPage').then((m) => ({ default: m.ImportsPage })))
const SettingsPage = lazy(() => import('@/features/settings/SettingsPage').then((m) => ({ default: m.SettingsPage })))

const SuppliersPage = lazy(() => import('@/features/suppliers/SuppliersPage').then((m) => ({ default: m.SuppliersPage })))
const ItemsPage = lazy(() => import('@/features/items/ItemsPage').then((m) => ({ default: m.ItemsPage })))
const ItemPage = lazy(() => import('@/features/items/ItemPage').then((m) => ({ default: m.ItemPage })))

const MastersPage = lazy(() => import('@/features/masters/MastersPage').then((m) => ({ default: m.MastersPage })))
const MasterPage = lazy(() => import('@/features/masters/MasterPage').then((m) => ({ default: m.MasterPage })))

const ScenariosPage = lazy(() => import('@/features/scenarios/ScenariosPage').then((m) => ({ default: m.ScenariosPage })))
const GhsPage = lazy(() => import('@/features/scenarios/GhsPage').then((m) => ({ default: m.GhsPage })))

const SdsListPage = lazy(() => import('@/features/sds/SdsListPage').then((m) => ({ default: m.SdsListPage })))
const SdsNewPage = lazy(() => import('@/features/sds/SdsNewPage').then((m) => ({ default: m.SdsNewPage })))
const SdsEditPage = lazy(() => import('@/features/sds/SdsEditPage').then((m) => ({ default: m.SdsEditPage })))
const SdsPrintPage = lazy(() => import('@/features/sds/SdsPrintPage').then((m) => ({ default: m.SdsPrintPage })))

const InboxPage = lazy(() => import('@/features/received/InboxPage').then((m) => ({ default: m.InboxPage })))
const ReceivedPage = lazy(() => import('@/features/received/ReceivedPage').then((m) => ({ default: m.ReceivedPage })))

const LabelsPage = lazy(() => import('@/features/labels/LabelsPage').then((m) => ({ default: m.LabelsPage })))
const LabelPage = lazy(() => import('@/features/labels/LabelPage').then((m) => ({ default: m.LabelPage })))
const LabelPrintPage = lazy(() => import('@/features/labels/LabelPrintPage').then((m) => ({ default: m.LabelPrintPage })))

const DatasetsPage = lazy(() => import('@/features/impact/DatasetsPage').then((m) => ({ default: m.DatasetsPage })))
const ImpactListPage = lazy(() => import('@/features/impact/ImpactListPage').then((m) => ({ default: m.ImpactListPage })))
const ImpactPage = lazy(() => import('@/features/impact/ImpactPage').then((m) => ({ default: m.ImpactPage })))
const CustomerListsPage = lazy(() => import('@/features/impact/CustomerListsPage').then((m) => ({ default: m.CustomerListsPage })))

const TradePage = lazy(() => import('@/features/trade/TradePage').then((m) => ({ default: m.TradePage })))
const TransportPage = lazy(() => import('@/features/trade/TransportPage').then((m) => ({ default: m.TransportPage })))
const ReviewPage = lazy(() => import('@/features/trade/ReviewPage').then((m) => ({ default: m.ReviewPage })))

const InventoryPage = lazy(() => import('@/features/inventory/InventoryPage').then((m) => ({ default: m.InventoryPage })))
const ContainerPage = lazy(() => import('@/features/inventory/ContainerPage').then((m) => ({ default: m.ContainerPage })))
const ContentsPage = lazy(() => import('@/features/reports/ContentsPage').then((m) => ({ default: m.ContentsPage })))
const SurveyPage = lazy(() => import('@/features/reports/SurveyPage').then((m) => ({ default: m.SurveyPage })))
const PrtrPage = lazy(() => import('@/features/reports/PrtrPage').then((m) => ({ default: m.PrtrPage })))
const PrtrRecordPage = lazy(() => import('@/features/reports/PrtrRecordPage').then((m) => ({ default: m.PrtrRecordPage })))
const SafetyPage = lazy(() => import('@/features/safety/SafetyPage').then((m) => ({ default: m.SafetyPage })))
const WorkPage = lazy(() => import('@/features/safety/WorkPage').then((m) => ({ default: m.WorkPage })))

const titles = {
  '/inventory': 'nav.inventory',
  '/safety': 'nav.safety',
  '/trade': 'nav.trade',
  '/transport': 'nav.transport',
  '/reviews': 'trade.title',
  '/impact': 'nav.impact',
  '/customer-lists': 'nav.customerLists',
  '/labels': 'nav.labels',
  '/sds': 'nav.sds',
  '/ghs': 'nav.ghs',
  '/suppliers': 'nav.suppliers',
  '/materials': 'nav.materials',
  '/masters': 'nav.masters',
  '/products': 'nav.products',
  '/substances': 'nav.substances',
  '/regulations': 'nav.regulations',
  '/imports': 'nav.imports',
  '/settings': 'nav.settings',
} as const

function SaveBadge() {
  const { t } = useTranslation()
  const state = useSaveState()
  return (
    <Badge variant={state === 'error' ? 'destructive' : 'outline'} role="status" data-testid="save-state">
      {state === 'saving' ? <Spinner /> : state === 'saved' ? <Check aria-hidden /> : <CircleAlert aria-hidden />}
      <span className="max-sm:sr-only">{t(`save.${state}`)}</span>
    </Badge>
  )
}

export function App() {
  const { t } = useTranslation()
  const { pathname } = useLocation()
  const [dialog, setDialog] = useState<ProjectDialogState>(null)
  const [commandOpen, setCommandOpen] = useState(false)

  const data = useLiveQuery(async () => {
    const workspace: Workspace =
      (await databases.real.settings.get('workspace'))?.value === 'demo' ? 'demo' : 'real'
    const db = databases[workspace]
    const [projects, activeId] = await Promise.all([
      db.projects.orderBy('name').toArray(),
      db.settings.get('activeProjectId'),
    ])
    return { workspace, projects, activeId: activeId?.value }
  })

  const createProject = useCallback(() => setDialog({ mode: 'create' }), [])
  const renameProject = useCallback((project: Project) => setDialog({ mode: 'rename', project }), [])

  const studio = useMemo<Studio | null>(
    () =>
      data
        ? {
            workspace: data.workspace,
            projects: data.projects,
            active: data.projects.find((p) => p.id === data.activeId),
            createProject,
            renameProject,
          }
        : null,
    [data, createProject, renameProject],
  )

  if (!studio) return <p className="p-6">{t('common.loading')}</p>

  const page = pathname.startsWith('/sds/inbox')
    ? t('nav.received')
    : pathname.startsWith('/reports/')
      ? t(pathname.startsWith('/reports/prtr') ? 'nav.prtr' : 'nav.contents')
    : pathname === '/regulations/datasets'
      ? t('nav.datasets')
      : t(titles[`/${pathname.split('/')[1]}` as keyof typeof titles] ?? 'nav.home')

  return (
    <StudioContext value={studio}>
      <TooltipProvider>
        <SidebarProvider>
          <div className="contents print:hidden">
            <AppSidebar />
          </div>
          <SidebarInset className="min-w-0">
            <header className="flex h-14 items-center gap-2 border-b px-3 print:hidden">
              <SidebarTrigger />
              <Separator orientation="vertical" className="h-5! self-center!" />
              <Breadcrumb aria-label={t('a11y.breadcrumb')} className="min-w-0 flex-1">
                <BreadcrumbList className="flex-nowrap">
                  {studio.active && (
                    <>
                      <BreadcrumbItem className="max-sm:hidden">
                        <span className="max-w-64 truncate">{studio.active.name}</span>
                      </BreadcrumbItem>
                      <BreadcrumbSeparator className="max-sm:hidden" />
                    </>
                  )}
                  <BreadcrumbItem>
                    <BreadcrumbPage>{page}</BreadcrumbPage>
                  </BreadcrumbItem>
                </BreadcrumbList>
              </Breadcrumb>
              <SaveBadge />
              <Button variant="outline" size="sm" onClick={() => setCommandOpen(true)}>
                <Search aria-hidden />
                <span className="max-sm:sr-only">{t('command.open')}</span>
                <kbd className="text-muted-foreground text-xs max-md:hidden">⌘K / Ctrl+K</kbd>
              </Button>
            </header>
            <div className="grid min-w-0 gap-4 p-4 md:p-6 print:block print:p-0">
              {studio.workspace === 'demo' && (
                <Alert className="print:hidden">
                  <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
                    {t('sample.banner')}
                    <Button variant="outline" size="sm" onClick={() => void setWorkspace('real').catch(() => undefined)}>
                      {t('sample.leave')}
                    </Button>
                  </AlertDescription>
                </Alert>
              )}
              <Notices />
              <Suspense fallback={<p>{t('common.loading')}</p>}>
                <Routes>
                  <Route path="/" element={<HomePage />} />
                  <Route path="/substances" element={<SubstancesPage />} />
                  <Route path="/suppliers" element={<SuppliersPage />} />
                  <Route path="/materials" element={<ItemsPage kind="material" />} />
                  <Route path="/materials/:id" element={<ItemPage kind="material" />} />
                  <Route path="/products" element={<ItemsPage kind="product" />} />
                  <Route path="/products/:id" element={<ItemPage kind="product" />} />
                  <Route path="/products/:id/scenarios" element={<ScenariosPage />} />
                  <Route path="/masters" element={<MastersPage />} />
                  <Route path="/masters/:id" element={<MasterPage />} />
                  <Route path="/sds/inbox" element={<InboxPage />} />
                  <Route path="/sds/inbox/:id" element={<ReceivedPage />} />
                  <Route path="/sds" element={<SdsListPage />} />
                  <Route path="/sds/new" element={<SdsNewPage />} />
                  <Route path="/sds/:id/edit" element={<SdsEditPage />} />
                  <Route path="/sds/:id/print/:revisionId" element={<SdsPrintPage />} />
                  <Route path="/labels" element={<LabelsPage />} />
                  <Route path="/labels/:id" element={<LabelPage />} />
                  <Route path="/labels/:id/print" element={<LabelPrintPage />} />
                  <Route path="/ghs" element={<GhsPage />} />
                  <Route path="/regulations" element={<RegulationsPage />} />
                  <Route path="/regulations/datasets" element={<DatasetsPage />} />
                  <Route path="/impact" element={<ImpactListPage />} />
                  <Route path="/impact/:id" element={<ImpactPage />} />
                  <Route path="/customer-lists" element={<CustomerListsPage />} />
                  <Route path="/trade" element={<TradePage />} />
                  <Route path="/transport" element={<TransportPage />} />
                  <Route path="/reviews/:id" element={<ReviewPage />} />
                  <Route path="/inventory" element={<InventoryPage />} />
                  <Route path="/inventory/:id" element={<ContainerPage />} />
                  <Route path="/reports/contents" element={<ContentsPage />} />
                  <Route path="/reports/contents/new" element={<SurveyPage />} />
                  <Route path="/reports/contents/:id" element={<SurveyPage />} />
                  <Route path="/reports/prtr" element={<PrtrPage />} />
                  <Route path="/reports/prtr/:id" element={<PrtrRecordPage />} />
                  <Route path="/safety" element={<SafetyPage />} />
                  <Route path="/safety/new" element={<WorkPage />} />
                  <Route path="/safety/:id" element={<WorkPage />} />
                  <Route path="/imports" element={<ImportsPage />} />
                  <Route path="/settings" element={<SettingsPage />} />
                  <Route path="*" element={<Navigate to="/" replace />} />
                </Routes>
              </Suspense>
            </div>
          </SidebarInset>
          <CommandMenu open={commandOpen} onOpenChange={setCommandOpen} />
          <ProjectDialog state={dialog} workspace={studio.workspace} onClose={() => setDialog(null)} />
        </SidebarProvider>
      </TooltipProvider>
      <Toaster />
    </StudioContext>
  )
}
