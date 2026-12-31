import { Component, lazy, Suspense, type ReactNode } from 'react'
import { BrowserRouter, Navigate, Route, Routes, useLocation, useParams } from 'react-router-dom'
import { TooltipProvider } from '@/components/ui/tooltip'
import { Toaster } from '@/components/ui/sonner'
import { Button } from '@/components/ui/button'
import { AppShell } from '@/components/app-shell'
import { appContext, canAccessPhClosingData } from '@/lib/app-context'
import { CollectionStoreProvider } from '@/lib/collection-store'
import type { CollectionLine } from '@/lib/demo-data'
import { LoginPage } from '@/pages/login-page'

const appBasename = appContext?.basePath?.replace(/\/$/, '') || undefined
const DashboardPage = lazy(() => import('@/pages/dashboard').then((module) => ({ default: module.DashboardPage })))
const MappedPhDashboardPage = lazy(() => import('@/pages/mapped-ph-dashboard').then((module) => ({ default: module.MappedPhDashboardPage })))
const HomeSummaryPage = appContext?.accountHandle?.mappedPh === true ? MappedPhDashboardPage : DashboardPage
const AccountHandlePage = lazy(() => import('@/pages/account-handle-page').then((module) => ({ default: module.AccountHandlePage })))
const CollectionPhListPage = lazy(() => import('@/pages/collection-ph-list-page').then((module) => ({ default: module.CollectionPhListPage })))
const CollectionPhVisitRecapPage = lazy(() => import('@/pages/collection-ph-visit-pages').then((module) => ({ default: module.CollectionPhVisitRecapPage })))
const CollectionPhReportPage = lazy(() => import('@/pages/collection-ph-report-page').then((module) => ({ default: module.CollectionPhReportPage })))
const CollectionPhPromisePage = lazy(() => import('@/pages/collection-ph-promise-page').then((module) => ({ default: module.CollectionPhPromisePage })))
const CollectionPhMappingProgressPage = lazy(() => import('@/pages/collection-ph-mapping-progress-page').then((module) => ({ default: module.CollectionPhMappingProgressPage })))
const CollectionPhMappingAccountsPage = lazy(() => import('@/pages/collection-ph-mapping-progress-page').then((module) => ({ default: module.CollectionPhMappingAccountsPage })))
const CollectionPhDebtorDetailPage = lazy(() => import('@/pages/collection-ph-visit-pages').then((module) => ({ default: module.CollectionPhDebtorDetailPage })))
const CollectionPhVisitHistoryPage = lazy(() => import('@/pages/collection-ph-visit-pages').then((module) => ({ default: module.CollectionPhVisitHistoryPage })))
const CollectionPhVisitCreatePage = lazy(() => import('@/pages/collection-ph-visit-pages').then((module) => ({ default: module.CollectionPhVisitCreatePage })))
const CollectionPhVisitDetailPage = lazy(() => import('@/pages/collection-ph-visit-pages').then((module) => ({ default: module.CollectionPhVisitDetailPage })))
const CollectionSegmentListPage = lazy(() => import('@/pages/collection-segment-pages').then((module) => ({ default: module.CollectionSegmentListPage })))
const CollectionSegmentDetailPage = lazy(() => import('@/pages/collection-segment-pages').then((module) => ({ default: module.CollectionSegmentDetailPage })))
const CollectionSegmentVisitCreatePage = lazy(() => import('@/pages/collection-segment-visit-pages').then((module) => ({ default: module.CollectionSegmentVisitCreatePage })))
const CollectionSegmentVisitHistoryPage = lazy(() => import('@/pages/collection-segment-visit-pages').then((module) => ({ default: module.CollectionSegmentVisitHistoryPage })))
const CollectionCreditVisitRecapPage = lazy(() => import('@/pages/collection-credit-visit-pages').then((module) => ({ default: module.CollectionCreditVisitRecapPage })))
const CollectionCreditVisitDetailPage = lazy(() => import('@/pages/collection-credit-visit-pages').then((module) => ({ default: module.CollectionCreditVisitDetailPage })))
const DebtorDetailPage = lazy(() => import('@/pages/collection-pages').then((module) => ({ default: module.DebtorDetailPage })))
const CollectionHistoryPage = lazy(() => import('@/pages/collection-pages').then((module) => ({ default: module.CollectionHistoryPage })))
const CollectionActivityPage = lazy(() => import('@/pages/collection-pages').then((module) => ({ default: module.CollectionActivityPage })))
const VisitFormPage = lazy(() => import('@/pages/visit-pages').then((module) => ({ default: module.VisitFormPage })))
const RbacAdminPage = lazy(() => import('@/pages/rbac-admin-page').then((module) => ({ default: module.RbacAdminPage })))
const CreditRealizationSettingsPage = lazy(() => import('@/pages/credit-realization-settings-page').then((module) => ({ default: module.CreditRealizationSettingsPage })))
const AuditLogPage = lazy(() => import('@/pages/audit-log-page').then((module) => ({ default: module.AuditLogPage })))
const CollectionPhClosingDataPage = lazy(() => import('@/pages/collection-ph-closing-data-page').then((module) => ({ default: module.CollectionPhClosingDataPage })))
const CreditWorkflowPage = lazy(() => import('@/pages/credit-workflow-page').then((module) => ({ default: module.CreditWorkflowPage })))
const CreditPipelineRecommendationsPage = lazy(() => import('@/pages/credit-pipeline-recommendations-page').then((module) => ({ default: module.CreditPipelineRecommendationsPage })))
const CreditProductsPage = lazy(() => import('@/pages/credit-products-page').then((module) => ({ default: module.CreditProductsPage })))

function AppRouteShell() {
  const location = useLocation()
  if (appContext?.auditLogOnly && location.pathname !== '/audit-log') return <Navigate to="/audit-log" replace />
  if (!appContext?.canViewAuditLog && location.pathname === '/audit-log') return <Navigate to={firstAccessiblePath()} replace />
  const creditCollectionPath = location.pathname.startsWith('/kredit/') || /^\/collection\/(?:kredit\/kunjungan|be|fe|sc)(?:\/|$)/.test(location.pathname)
  const collectionPath = (location.pathname === '/' || location.pathname.startsWith('/collection/') || location.pathname.startsWith('/account-handle') || location.pathname === '/hapus-buku' || location.pathname.startsWith('/hapus-buku/')) && !creditCollectionPath
  const inputOnlyReferralRoute = /^\/credit\/referrals\/?$/.test(location.pathname) && appContext?.creditAccess?.canInput === true
  if ((location.pathname.startsWith('/credit') || location.pathname.startsWith('/kredit/')) && appContext?.menuAccess?.creditWorkspace === false && !inputOnlyReferralRoute) return <Navigate to={firstAccessiblePath()} replace />
  if (collectionPath && appContext?.menuAccess?.collectionWorkspace === false) return <Navigate to={firstAccessiblePath()} replace />
  return <AppShell />
}

class VisitCreateErrorBoundary extends Component<{ children: ReactNode }, { hasError: boolean }> {
  state = { hasError: false }

  static getDerivedStateFromError() {
    return { hasError: true }
  }

  componentDidCatch(error: Error) {
    console.error('Halaman Catat Kunjungan gagal ditampilkan:', error)
  }

  render() {
    if (this.state.hasError) {
      return <div className="page-stack">
        <section className="rounded-lg border bg-card px-5 py-10 text-center" role="alert">
          <h1 className="text-lg font-semibold">Halaman Catat Kunjungan gagal dibuka</h1>
          <p className="mt-2 text-sm text-muted-foreground">Muat ulang halaman. Jika masih terjadi, hubungi administrator dan sertakan error di Console browser.</p>
          <Button type="button" className="mt-4" onClick={() => window.location.reload()}>Muat ulang halaman</Button>
        </section>
      </div>
    }
    return this.props.children
  }
}

function RouteLoading() {
  return <div className="route-loading" role="status">Memuat tampilan…</div>
}

function LegacyHapusBukuRedirect() {
  const { pathname, search, hash } = useLocation()
  const target = pathname
    .replace(/^\/collection\/hapus-buku(?=\/|$)/, '/hapus-buku')
    .replace(/^\/collection\/janji-bayar(?=\/|$)/, '/hapus-buku/janji-bayar')
    .replace(/^\/collection\/visits(?=\/|$)/, '/hapus-buku/kunjungan')
    .replace(/^\/account-handle(?=\/|$)/, '/hapus-buku/account-handle')
  return <Navigate to={`${target}${search}${hash}`} replace />
}

function LegacyCreditCollectionRedirect() {
  const { pathname, search, hash } = useLocation()
  const target = pathname
    .replace(/^\/collection\/kredit\/kunjungan(?=\/|$)/, '/kredit/kunjungan')
    .replace(/^\/collection\/(be|fe|sc)(?=\/|$)/, '/kredit/$1')
  return <Navigate to={`${target === pathname ? '/' : target}${search}${hash}`} replace />
}

type MenuKey = 'dashboard' | 'phVisits' | 'phPromises' | 'phReport' | 'phMappingProgress' | 'hapus-buku' | 'be' | 'fe' | 'sc'

function canAccessMenu(menu: MenuKey) {
  const access = appContext?.menuAccess
  if (!access) return true
  const creditLineMenu = menu === 'be' || menu === 'fe' || menu === 'sc'
  if (creditLineMenu ? access.creditWorkspace === false : access.collectionWorkspace === false) return false
  if (menu === 'dashboard') return access.dashboard !== false
  if (menu === 'phVisits') return access.phVisits !== false
  if (menu === 'phPromises') return access.phPromises !== false
  if (menu === 'phReport') return access.phReport !== false
  if (menu === 'phMappingProgress') return access.phMappingProgress !== false
  return access.collection?.[menu] !== false
}

function firstAccessiblePath() {
  if (appContext?.menuAccess?.collectionWorkspace !== false && canAccessMenu('dashboard')) return '/'
  if (appContext?.menuAccess?.collectionWorkspace !== false && appContext?.accountHandle?.ph === true) return '/hapus-buku/account-handle'
  if (canAccessMenu('phVisits')) return '/hapus-buku/kunjungan'
  if (canAccessMenu('phPromises')) return '/hapus-buku/janji-bayar'
  if (canAccessMenu('phReport')) return '/hapus-buku/laporan'
  if (canAccessMenu('phMappingProgress')) return '/hapus-buku/progres-mapping'
  if (appContext?.menuAccess?.creditWorkspace !== false && appContext?.creditAccess?.canViewReferrals) return '/credit/referrals'
  if (appContext?.creditAccess?.canInput) return '/credit/referrals?new=1'
  if (appContext?.menuAccess?.creditWorkspace !== false && appContext?.creditAccess?.canViewPipeline) return '/credit/pipeline'
  if (appContext?.menuAccess?.creditWorkspace !== false && appContext?.creditAccess?.canViewRecommendations) return '/credit/pipeline-recommendations'
  if (appContext?.menuAccess?.creditWorkspace !== false && appContext?.creditAccess?.canViewAgenda) return '/credit/agenda'
  if (appContext?.menuAccess?.creditWorkspace !== false && appContext?.creditAccess?.canAssign) return '/credit/assignment'
  if (appContext?.menuAccess?.creditWorkspace !== false && appContext?.creditAccess?.canManageProducts) return '/credit/products'
  const creditLineAccess = appContext?.menuAccess?.collection
  const canViewCreditVisits = appContext?.menuAccess?.creditWorkspace !== false
    && (!creditLineAccess || ['be', 'fe', 'sc'].some((line) => creditLineAccess[line as 'be' | 'fe' | 'sc'] !== false))
  if (canViewCreditVisits) return '/kredit/kunjungan'
  for (const line of ['be', 'fe', 'sc'] as const) {
    if (canAccessMenu(line)) return `/kredit/${line}`
  }
  if (canAccessMenu('hapus-buku')) return '/hapus-buku'
  if (appContext?.canAccessRbacMatrix) return '/setting_rbac'
  if (canAccessPhClosingData()) return '/admin/data-hapus-buku'
  if (appContext?.canViewAuditLog) return '/audit-log'
  return '/no-menu'
}

function GuardedMenu({ menu, children }: { menu: MenuKey; children: ReactNode }) {
  return canAccessMenu(menu) ? children : <Navigate to={firstAccessiblePath()} replace />
}

function AccountHandleGuard({ children }: { children: ReactNode }) {
  return appContext?.accountHandle?.ph === true ? children : <Navigate to={firstAccessiblePath()} replace />
}

function CollectionLineGuard({ children }: { children: ReactNode }) {
  const { lineId } = useParams()
  const line = lineId as CollectionLine
  if (line !== 'hapus-buku' && line !== 'be' && line !== 'fe' && line !== 'sc') return <Navigate to={firstAccessiblePath()} replace />
  return <GuardedMenu menu={line}>{children}</GuardedMenu>
}

function CreditVisitGuard({ children }: { children: ReactNode }) {
  const access = appContext?.menuAccess?.collection
  const canView = !access || ['be', 'fe', 'sc'].some((line) => access[line as 'be' | 'fe' | 'sc'] !== false)
  return appContext?.menuAccess?.creditWorkspace !== false && canView ? children : <Navigate to={firstAccessiblePath()} replace />
}

function CreditReferralGuard({ children }: { children: ReactNode }) {
  const location = useLocation()
  const canInputOnly = appContext?.creditAccess?.canInput === true && /^\/credit\/referrals\/?$/.test(location.pathname)
  return (appContext?.menuAccess?.creditWorkspace !== false || canInputOnly) && (appContext?.creditAccess?.canViewReferrals === true || canInputOnly) ? children : <Navigate to={firstAccessiblePath()} replace />
}

function CreditWorkspaceGuard({ children }: { children: ReactNode }) {
  return appContext?.menuAccess?.creditWorkspace !== false && (appContext?.creditAccess?.canViewReferrals === true || appContext?.creditAccess?.canViewPipeline === true || appContext?.creditAccess?.canViewRecommendations === true || appContext?.creditAccess?.canViewAgenda === true || appContext?.creditAccess?.canAssign === true || appContext?.creditAccess?.canManageProducts === true)
    ? children
    : <Navigate to={firstAccessiblePath()} replace />
}

function CreditAssignmentGuard({ children }: { children: ReactNode }) {
  return appContext?.menuAccess?.creditWorkspace !== false && appContext?.creditAccess?.canAssign === true ? children : <Navigate to={firstAccessiblePath()} replace />
}

function CreditProductsGuard({ children }: { children: ReactNode }) {
  return appContext?.menuAccess?.creditWorkspace !== false && appContext?.creditAccess?.canManageProducts === true ? children : <Navigate to={firstAccessiblePath()} replace />
}

function CreditPipelineGuard({ children }: { children: ReactNode }) {
  return appContext?.menuAccess?.creditWorkspace !== false && appContext?.creditAccess?.canViewPipeline === true ? children : <Navigate to={firstAccessiblePath()} replace />
}

function CreditPipelineRecommendationsGuard({ children }: { children: ReactNode }) {
  return appContext?.menuAccess?.creditWorkspace !== false && appContext?.creditAccess?.canViewRecommendations === true ? children : <Navigate to={firstAccessiblePath()} replace />
}

function NoMenuPage() {
  return <div className="page-stack"><div className="rounded-lg border bg-card px-5 py-12 text-center text-sm text-muted-foreground">Akun ini belum diberi akses ke menu mana pun. Hubungi administrator Visitin.</div></div>
}

function App() {
  return (
    <BrowserRouter basename={appBasename}>
      <TooltipProvider>
        <CollectionStoreProvider>
            <Routes>
              <Route element={<AppRouteShell />}>
              <Route path="audit-log" element={appContext?.canViewAuditLog ? <Suspense fallback={<RouteLoading />}><AuditLogPage /></Suspense> : <Navigate to="/" replace />} />
              <Route index element={appContext?.authenticated === false ? <Navigate to="/login" replace /> : <GuardedMenu menu="dashboard"><Suspense fallback={<RouteLoading />}><HomeSummaryPage /></Suspense></GuardedMenu>} />
              <Route path="no-menu" element={<NoMenuPage />} />
              <Route path="credit" element={<CreditWorkspaceGuard><Suspense fallback={<RouteLoading />}><CreditWorkflowPage /></Suspense></CreditWorkspaceGuard>} />
              <Route path="credit/assignment" element={<CreditAssignmentGuard><Suspense fallback={<RouteLoading />}><CreditWorkflowPage /></Suspense></CreditAssignmentGuard>} />
              <Route path="credit/referrals" element={<CreditReferralGuard><Suspense fallback={<RouteLoading />}><CreditWorkflowPage /></Suspense></CreditReferralGuard>} />
              <Route path="credit/referrals/:referralId" element={<CreditReferralGuard><Suspense fallback={<RouteLoading />}><CreditWorkflowPage /></Suspense></CreditReferralGuard>} />
              <Route path="credit/pipeline" element={<CreditPipelineGuard><Suspense fallback={<RouteLoading />}><CreditWorkflowPage /></Suspense></CreditPipelineGuard>} />
              <Route path="credit/pipeline-recommendations" element={<CreditPipelineRecommendationsGuard><Suspense fallback={<RouteLoading />}><CreditPipelineRecommendationsPage /></Suspense></CreditPipelineRecommendationsGuard>} />
              <Route path="credit/pipeline/:referralId" element={<CreditPipelineGuard><Suspense fallback={<RouteLoading />}><CreditWorkflowPage /></Suspense></CreditPipelineGuard>} />
              <Route path="credit/agenda" element={appContext?.creditAccess?.canViewAgenda ? <Suspense fallback={<RouteLoading />}><CreditWorkflowPage /></Suspense> : <Navigate to={firstAccessiblePath()} replace />} />
              <Route path="credit/products" element={<CreditProductsGuard><Suspense fallback={<RouteLoading />}><CreditProductsPage /></Suspense></CreditProductsGuard>} />
              <Route path="home" element={<Navigate to="/" replace />} />
              <Route path="setting_rbac" element={appContext?.canAccessRbacMatrix ? <Suspense fallback={<RouteLoading />}><RbacAdminPage /></Suspense> : <Navigate to="/" replace />} />
              <Route path="admin/integrasi-api" element={appContext?.canAccessRbacMatrix ? <Suspense fallback={<RouteLoading />}><CreditRealizationSettingsPage /></Suspense> : <Navigate to="/" replace />} />
              <Route path="admin/data-hapus-buku" element={canAccessPhClosingData() ? <Suspense fallback={<RouteLoading />}><CollectionPhClosingDataPage /></Suspense> : <Navigate to={firstAccessiblePath()} replace />} />
              <Route path="hapus-buku/account-handle/ph/:account/kunjungan/new" element={<VisitCreateErrorBoundary><AccountHandleGuard><Suspense fallback={<RouteLoading />}><CollectionPhVisitCreatePage assignedOnly /></Suspense></AccountHandleGuard></VisitCreateErrorBoundary>} />
              <Route path="hapus-buku/account-handle/ph/:account/kunjungan/:visitId" element={<AccountHandleGuard><Suspense fallback={<RouteLoading />}><CollectionPhVisitDetailPage assignedOnly /></Suspense></AccountHandleGuard>} />
              <Route path="hapus-buku/account-handle/ph/:account/riwayat" element={<AccountHandleGuard><Suspense fallback={<RouteLoading />}><CollectionPhVisitHistoryPage assignedOnly /></Suspense></AccountHandleGuard>} />
              <Route path="hapus-buku/account-handle/ph/:account" element={<AccountHandleGuard><Suspense fallback={<RouteLoading />}><CollectionPhDebtorDetailPage assignedOnly /></Suspense></AccountHandleGuard>} />
              <Route path="hapus-buku/account-handle" element={<AccountHandleGuard><Suspense fallback={<RouteLoading />}><AccountHandlePage /></Suspense></AccountHandleGuard>} />
              <Route path="hapus-buku/kunjungan" element={<GuardedMenu menu="phVisits"><Suspense fallback={<RouteLoading />}><CollectionPhVisitRecapPage /></Suspense></GuardedMenu>} />
              <Route path="hapus-buku/laporan" element={<GuardedMenu menu="phReport"><Suspense fallback={<RouteLoading />}><CollectionPhReportPage /></Suspense></GuardedMenu>} />
              <Route path="hapus-buku/janji-bayar" element={<GuardedMenu menu="phPromises"><Suspense fallback={<RouteLoading />}><CollectionPhPromisePage /></Suspense></GuardedMenu>} />
              <Route path="hapus-buku/progres-mapping/:employeeId" element={<GuardedMenu menu="phMappingProgress"><Suspense fallback={<RouteLoading />}><CollectionPhMappingAccountsPage /></Suspense></GuardedMenu>} />
              <Route path="hapus-buku/progres-mapping" element={<GuardedMenu menu="phMappingProgress"><Suspense fallback={<RouteLoading />}><CollectionPhMappingProgressPage /></Suspense></GuardedMenu>} />
              <Route path="hapus-buku/:account/kunjungan/new" element={<VisitCreateErrorBoundary><GuardedMenu menu="hapus-buku"><Suspense fallback={<RouteLoading />}><CollectionPhVisitCreatePage /></Suspense></GuardedMenu></VisitCreateErrorBoundary>} />
              <Route path="hapus-buku/:account/kunjungan/:visitId" element={<GuardedMenu menu="hapus-buku"><Suspense fallback={<RouteLoading />}><CollectionPhVisitDetailPage /></Suspense></GuardedMenu>} />
              <Route path="hapus-buku/:account/riwayat" element={<GuardedMenu menu="hapus-buku"><Suspense fallback={<RouteLoading />}><CollectionPhVisitHistoryPage /></Suspense></GuardedMenu>} />
              <Route path="hapus-buku/:account" element={<GuardedMenu menu="hapus-buku"><Suspense fallback={<RouteLoading />}><CollectionPhDebtorDetailPage /></Suspense></GuardedMenu>} />
              <Route path="hapus-buku" element={<GuardedMenu menu="hapus-buku"><Suspense fallback={<RouteLoading />}><CollectionPhListPage /></Suspense></GuardedMenu>} />
              <Route path="account-handle/*" element={<LegacyHapusBukuRedirect />} />
              <Route path="collection/hapus-buku/*" element={<LegacyHapusBukuRedirect />} />
              <Route path="collection/janji-bayar/*" element={<LegacyHapusBukuRedirect />} />
              <Route path="collection/visits/*" element={<LegacyHapusBukuRedirect />} />
              <Route path="kredit/kunjungan" element={<CreditVisitGuard><Suspense fallback={<RouteLoading />}><CollectionCreditVisitRecapPage /></Suspense></CreditVisitGuard>} />
              <Route path="kredit/kunjungan/:visitId" element={<CreditVisitGuard><Suspense fallback={<RouteLoading />}><CollectionCreditVisitDetailPage /></Suspense></CreditVisitGuard>} />
              <Route path="kredit/:lineId/:kodeKantor/:noRekening/kunjungan/new" element={<CollectionLineGuard><Suspense fallback={<RouteLoading />}><CollectionSegmentVisitCreatePage /></Suspense></CollectionLineGuard>} />
              <Route path="kredit/:lineId/:kodeKantor/:noRekening/riwayat" element={<CollectionLineGuard><Suspense fallback={<RouteLoading />}><CollectionSegmentVisitHistoryPage /></Suspense></CollectionLineGuard>} />
              <Route path="kredit/:lineId/:kodeKantor/:noRekening" element={<CollectionLineGuard><Suspense fallback={<RouteLoading />}><CollectionSegmentDetailPage /></Suspense></CollectionLineGuard>} />
              <Route path="kredit/:lineId/:debtorId/history" element={<CollectionLineGuard><Suspense fallback={<RouteLoading />}><CollectionHistoryPage /></Suspense></CollectionLineGuard>} />
              <Route path="kredit/:lineId/:debtorId/visit" element={<CollectionLineGuard><Suspense fallback={<RouteLoading />}><VisitFormPage /></Suspense></CollectionLineGuard>} />
              <Route path="kredit/:lineId/:debtorId/activity" element={<CollectionLineGuard><Suspense fallback={<RouteLoading />}><CollectionActivityPage /></Suspense></CollectionLineGuard>} />
              <Route path="kredit/:lineId/:debtorId" element={<CollectionLineGuard><Suspense fallback={<RouteLoading />}><DebtorDetailPage /></Suspense></CollectionLineGuard>} />
              <Route path="kredit/:lineId" element={<CollectionLineGuard><Suspense fallback={<RouteLoading />}><CollectionSegmentListPage /></Suspense></CollectionLineGuard>} />
              <Route path="collection/kredit/kunjungan/*" element={<LegacyCreditCollectionRedirect />} />
              <Route path="collection/be/*" element={<LegacyCreditCollectionRedirect />} />
              <Route path="collection/fe/*" element={<LegacyCreditCollectionRedirect />} />
              <Route path="collection/sc/*" element={<LegacyCreditCollectionRedirect />} />
              <Route path="collection/:lineId/*" element={<LegacyCreditCollectionRedirect />} />
              <Route path="*" element={<Navigate to="/" replace />} />
              </Route>
              <Route path="login" element={appContext?.authenticated ? <Navigate to="/" replace /> : <LoginPage />} />
            </Routes>
          <Toaster position="top-right" richColors />
        </CollectionStoreProvider>
      </TooltipProvider>
    </BrowserRouter>
  )
}

export default App
