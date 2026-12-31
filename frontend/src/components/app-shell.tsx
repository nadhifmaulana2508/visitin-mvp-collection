import { useEffect, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import {
  Archive,
  ArrowLeftRight,
  Bell,
  BriefcaseBusiness,
  ClipboardList,
  ClipboardClock,
  ClipboardCheck,
  CalendarClock,
  ChevronLeft,
  Database,
  Download,
  HandCoins,
  Info,
  Landmark,
  LayoutDashboard,
  LogOut,
  Menu,
  MoreHorizontal,
  PanelLeftClose,
  PanelLeftOpen,
  RefreshCw,
  ShieldAlert,
  Sun,
  Moon,
  PanelsTopLeft,
  Plus,
  Settings2,
  ScrollText,
  UsersRound,
} from 'lucide-react'
import { useTheme } from 'next-themes'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { AppBreadcrumb } from '@/components/app-breadcrumb'
import { collectionNavigationLabels } from '@/components/collection-navigation'
import { creditArea, creditMenuItems } from '@/components/credit-navigation'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Separator } from '@/components/ui/separator'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import {
  Sheet,
  SheetContent,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet'
import { appContext, canAccessPhClosingData, demoIdentity } from '@/lib/app-context'
import { formatPhCurrency, formatPhDate } from '@/lib/collection-ph-api'
import { loadPhPtpNotifications, type PhPtpNotification } from '@/lib/collection-ph-notification-api'
import { lineInfo, type CollectionLine } from '@/lib/demo-data'
import lightVisitinLogo from '@/assets/visitin-logo-light.jpeg'
import darkVisitinLogo from '@/assets/visitin-logo-dark.jpeg'

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>
}

function isStandaloneApp() {
  if (typeof window === 'undefined') return false
  return window.matchMedia('(display-mode: standalone)').matches
    || (navigator as Navigator & { standalone?: boolean }).standalone === true
}

function isAppleMobileDevice() {
  if (typeof navigator === 'undefined') return false
  return /iPhone|iPad|iPod/.test(navigator.userAgent)
    || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
}

const collectionLinks: { line: CollectionLine; icon: typeof Archive }[] = [
  { line: 'hapus-buku', icon: Archive },
  { line: 'be', icon: ShieldAlert },
  { line: 'fe', icon: ClipboardList },
  { line: 'sc', icon: HandCoins },
]

const creditCollectionLines = ['be', 'fe', 'sc'] as const

function isCreditWorkspacePath(pathname: string) {
  return pathname.startsWith('/credit')
    || pathname.startsWith('/kredit/')
    || /^\/collection\/(?:kredit\/kunjungan|be|fe|sc)(?:\/|$)/.test(pathname)
}

function isAdminWorkspacePath(pathname: string) {
  return pathname === '/setting_rbac'
    || pathname.startsWith('/setting_rbac/')
    || pathname === '/admin/integrasi-api'
    || pathname.startsWith('/admin/integrasi-api/')
    || pathname === '/admin/data-hapus-buku'
    || pathname.startsWith('/admin/data-hapus-buku/')
    || pathname === '/audit-log'
    || pathname.startsWith('/audit-log/')
}

function hasCreditWorkflowAccess() {
  const access = appContext?.creditAccess
  return access?.canViewReferrals === true
    || access?.canInput === true
    || access?.canViewPipeline === true
    || access?.canViewRecommendations === true
    || access?.canViewAgenda === true
    || access?.canAssign === true
    || access?.canManageProducts === true
}

function canViewCreditCollectionVisit() {
  const menuAccess = appContext?.menuAccess
  return menuAccess?.creditWorkspace !== false
    && (!menuAccess?.collection || creditCollectionLines.some((line) => menuAccess.collection?.[line] !== false))
}

function visibleCreditCollectionLines() {
  if (appContext?.menuAccess?.creditWorkspace === false) return []
  return creditCollectionLines.filter((line) => appContext?.menuAccess?.collection?.[line] !== false)
}

function hasCreditWorkspaceAccess() {
  return (appContext?.menuAccess?.creditWorkspace !== false || appContext?.creditAccess?.canInput === true)
    && (hasCreditWorkflowAccess() || canViewCreditCollectionVisit() || visibleCreditCollectionLines().length > 0)
}

function creditWorkspaceTarget() {
  if (appContext?.creditAccess?.canInput === true && !hasCreditWorkflowAccessExceptInput()) return '/credit/referrals?new=1'
  if (hasCreditWorkflowAccess()) return '/credit'
  if (canViewCreditCollectionVisit()) return '/kredit/kunjungan'
  const line = visibleCreditCollectionLines()[0]
  return line ? `/kredit/${line}` : '/no-menu'
}

function hasCreditWorkflowAccessExceptInput() {
  const access = appContext?.creditAccess
  return access?.canViewReferrals === true
    || access?.canViewPipeline === true
    || access?.canViewRecommendations === true
    || access?.canViewAgenda === true
    || access?.canAssign === true
    || access?.canManageProducts === true
}

function collectionPhWorkspaceAvailable() {
  const access = appContext?.menuAccess
  return access?.collectionWorkspace !== false && (
    access?.dashboard !== false
    || appContext?.accountHandle?.ph === true
    || access?.phVisits !== false
    || access?.phPromises === true
    || access?.phReport !== false
    || access?.phMappingProgress !== false
    || access?.collection?.['hapus-buku'] !== false
  )
}

function collectionPhWorkspaceTarget() {
  const access = appContext?.menuAccess
  if (access?.dashboard !== false) return '/'
  if (appContext?.accountHandle?.ph === true) return '/hapus-buku/account-handle'
  if (access?.phVisits !== false) return '/hapus-buku/kunjungan'
  if (access?.phPromises === true) return '/hapus-buku/janji-bayar'
  if (access?.phReport !== false) return '/hapus-buku/laporan'
  if (access?.phMappingProgress !== false) return '/hapus-buku/progres-mapping'
  if (access?.collection?.['hapus-buku'] !== false) return '/hapus-buku'
  return '/no-menu'
}

function adminWorkspaceAvailable() {
  return appContext?.menuAccess?.adminWorkspace
    ?? (appContext?.canAccessRbacMatrix === true
      || canAccessPhClosingData()
      || appContext?.canViewAuditLog === true)
}

function adminWorkspaceTarget() {
  if (appContext?.canAccessRbacMatrix === true) return '/setting_rbac'
  if (canAccessPhClosingData()) return '/admin/data-hapus-buku'
  if (appContext?.canViewAuditLog === true) return '/audit-log'
  return '/no-menu'
}

function availableWorkspaceCount() {
  return [collectionPhWorkspaceAvailable(), hasCreditWorkspaceAccess(), adminWorkspaceAvailable()].filter(Boolean).length
}

function Brand({ workspace = 'collection' }: { workspace?: 'collection' | 'credit' | 'admin' }) {
  const { resolvedTheme } = useTheme()
  const logo = resolvedTheme === 'dark' ? darkVisitinLogo : lightVisitinLogo
  return (
    <div className="brand-lockup">
      <div className="brand-mark" aria-hidden="true"><img className="brand-symbol-image" src={logo} alt="" /></div>
      <div className="brand-copy">
        <span className="brand-name">Visitin</span>
        <span className="brand-subtitle">{workspace === 'credit' ? 'Kredit' : workspace === 'admin' ? 'Administrasi' : 'Hapus Buku'}</span>
      </div>
    </div>
  )
}

function daysUntilDate(date: string, today: string) {
  const parse = (value: string) => {
    const [year, month, day] = value.split('-').map(Number)
    return year && month && day ? Date.UTC(year, month - 1, day) : Number.NaN
  }
  const due = parse(date)
  const current = parse(today)
  return Number.isFinite(due) && Number.isFinite(current) ? Math.round((due - current) / 86_400_000) : null
}

function promiseDueLabel(days: number | null) {
  if (days === 0) return 'Hari ini'
  if (days === 1) return 'Besok'
  return days === null ? 'Janji PTP' : `H-${days}`
}

type SidebarNavigationProps = {
  onNavigate?: () => void
  onProfile?: () => void
  onToggleTheme: () => void
  onReload: () => void
  onLogout: () => void
  themeIsDark: boolean
  loggingOut: boolean
  profileName: string
  profileRole: string
}

function SidebarNavigation({ onNavigate, onProfile, onToggleTheme, onReload, onLogout, themeIsDark, loggingOut, profileName, profileRole }: SidebarNavigationProps) {
  const { pathname } = useLocation()
  const workspace = isAdminWorkspacePath(pathname) ? 'admin' : isCreditWorkspacePath(pathname) ? 'credit' : 'collection'
  const menuAccess = appContext?.menuAccess
  const hasAccountHandle = appContext?.accountHandle?.ph === true
  const auditLogOnly = appContext?.auditLogOnly === true
  const creditAccess = appContext?.creditAccess
  const visibleCollectionLinks = collectionLinks.filter(({ line }) => line === 'hapus-buku' && menuAccess?.collection?.[line] !== false)
  const visibleCreditLinks = collectionLinks.filter(({ line }) => line !== 'hapus-buku' && visibleCreditCollectionLines().includes(line as (typeof creditCollectionLines)[number]))
  const canViewCreditVisits = canViewCreditCollectionVisit()
  const visibleCreditMenuItems = creditMenuItems
    .filter(({ isVisible, path }) => isVisible(creditAccess || {}) && (path !== '/credit' || hasCreditWorkflowAccessExceptInput()))
  const canViewPhReport = menuAccess?.phReport !== false
  const canViewMappingProgress = menuAccess?.phMappingProgress !== false
  return <>
    <nav className="sidebar-nav" aria-label={workspace === 'credit' ? 'Navigasi Kredit' : workspace === 'admin' ? 'Navigasi Administrasi' : 'Navigasi Hapus Buku'}>
      {auditLogOnly && <div className="nav-group">
        <span className="nav-group-label">Administrasi</span>
        <NavLink to="/audit-log" onClick={onNavigate} className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`} title={collectionNavigationLabels.auditLog}>
          <ScrollText size={18} /> <span className="nav-label">{collectionNavigationLabels.auditLog}</span>
        </NavLink>
        <a className="nav-link" href={`${(appContext?.basePath || '').replace(/\/$/, '')}/home`} title="Kembali ke aplikasi">
          <LayoutDashboard size={18} /> <span className="nav-label">Kembali ke aplikasi</span>
        </a>
      </div>}

      {!auditLogOnly && workspace === 'credit' && visibleCreditMenuItems.length > 0 && <div className="nav-group">
        <span className="nav-group-label">{creditArea.label}</span>
        {visibleCreditMenuItems.map(({ label, icon: Icon, path }) => (
          <NavLink key={path} to={path} end={path === creditArea.path} onClick={onNavigate} className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`} title={label}>
            <Icon size={18} /> <span className="nav-label">{label}</span>
          </NavLink>
        ))}
      </div>}
      {!auditLogOnly && workspace === 'credit' && creditAccess?.canInput === true && !hasCreditWorkflowAccessExceptInput() && <div className="nav-group">
        <span className="nav-group-label">Kredit</span>
        <NavLink to="/credit/referrals?new=1" onClick={onNavigate} className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`} title="Input Prospek">
          <BriefcaseBusiness size={18} /> <span className="nav-label">Input Prospek</span>
        </NavLink>
      </div>}

      {!auditLogOnly && workspace === 'credit' && (canViewCreditVisits || visibleCreditLinks.length > 0) && <div className="nav-group">
        <span className="nav-group-label">Collection Kredit</span>
        {canViewCreditVisits && <NavLink to="/kredit/kunjungan" onClick={onNavigate} className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`} title={collectionNavigationLabels.creditVisits}>
          <ClipboardClock size={18} /> <span className="nav-label">{collectionNavigationLabels.creditVisits}</span>
        </NavLink>}
        {visibleCreditLinks.map(({ line, icon: Icon }) => (
          <NavLink key={line} to={`/kredit/${line}`} onClick={onNavigate} className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`} title={lineInfo[line].label}>
            <Icon size={18} /> <span className="nav-label">{lineInfo[line].label}</span>
          </NavLink>
        ))}
      </div>}

      {!auditLogOnly && workspace === 'collection' && (menuAccess?.dashboard !== false || hasAccountHandle) && <div className="nav-group">
        <span className="nav-group-label">Hapus Buku</span>
        {menuAccess?.dashboard !== false && <NavLink to="/" end onClick={onNavigate} className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`} title={collectionNavigationLabels.dashboard}>
          <LayoutDashboard size={18} /> <span className="nav-label">{collectionNavigationLabels.dashboard}</span>
        </NavLink>}
        {hasAccountHandle && <NavLink to="/hapus-buku/account-handle" onClick={onNavigate} className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`} title={collectionNavigationLabels.accountHandle}>
          <BriefcaseBusiness size={18} /> <span className="nav-label">{collectionNavigationLabels.accountHandle}</span>
        </NavLink>}
      </div>}

      {!auditLogOnly && workspace === 'collection' && (menuAccess?.phVisits !== false || menuAccess?.phPromises === true || canViewPhReport || canViewMappingProgress) && <div className="nav-group">
        <span className="nav-group-label">Aktivitas</span>
        {menuAccess?.phVisits !== false && <NavLink to="/hapus-buku/kunjungan" onClick={onNavigate} className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`} title={collectionNavigationLabels.phVisits}>
          <ClipboardClock size={18} /> <span className="nav-label">{collectionNavigationLabels.phVisits}</span>
        </NavLink>}
        {menuAccess?.phPromises === true && <NavLink to="/hapus-buku/janji-bayar" onClick={onNavigate} className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`} title="Janji Bayar">
          <CalendarClock size={18} /> <span className="nav-label">Janji Bayar</span>
        </NavLink>}
        {canViewPhReport && <NavLink to="/hapus-buku/laporan" onClick={onNavigate} className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`} title={collectionNavigationLabels.phReport}>
          <ClipboardCheck size={18} /> <span className="nav-label">{collectionNavigationLabels.phReport}</span>
        </NavLink>}
        {canViewMappingProgress && <NavLink to="/hapus-buku/progres-mapping" onClick={onNavigate} className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`} title={collectionNavigationLabels.phMappingProgress}>
          <UsersRound size={18} /> <span className="nav-label">{collectionNavigationLabels.phMappingProgress}</span>
        </NavLink>}
      </div>}

      {!auditLogOnly && workspace === 'collection' && visibleCollectionLinks.length > 0 && <div className="nav-group">
        <div className="nav-group-heading">
          <span className="nav-group-label">Penagihan</span>
          <span className="nav-group-count">{visibleCollectionLinks.length}</span>
        </div>
        {visibleCollectionLinks.map(({ line, icon: Icon }) => (
          <NavLink key={line} to={line === 'hapus-buku' ? '/hapus-buku' : `/kredit/${line}`} onClick={onNavigate} data-grid-active={line === 'hapus-buku' ? String(pathname === '/hapus-buku' || (pathname.startsWith('/hapus-buku/') && !pathname.includes('/kunjungan') && !pathname.includes('/progres-mapping') && !pathname.includes('/laporan') && !pathname.includes('/janji-bayar') && !pathname.includes('/hapus-buku/account-handle'))) : undefined} className={({ isActive }) => {
            const lineActive = line === 'hapus-buku'
              ? pathname === '/hapus-buku' || (pathname.startsWith('/hapus-buku/') && !pathname.includes('/kunjungan') && !pathname.includes('/progres-mapping') && !pathname.includes('/laporan') && !pathname.includes('/janji-bayar') && !pathname.includes('/hapus-buku/account-handle'))
              : isActive
            return `nav-link collection-nav-link${lineActive ? ' active' : ''}`
          }} title={lineInfo[line].label}>
            <Icon size={18} />
            <span className="nav-label">{lineInfo[line].label}</span>
          </NavLink>
        ))}
      </div>}

      {!auditLogOnly && workspace === 'admin' && (appContext?.canAccessRbacMatrix || canAccessPhClosingData() || appContext?.canViewAuditLog) && <div className="nav-group">
        <span className="nav-group-label">Administrasi</span>
        {appContext?.canAccessRbacMatrix && <NavLink to="/setting_rbac" onClick={onNavigate} className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`} title={collectionNavigationLabels.accessMatrix}>
          <Settings2 size={18} /> <span className="nav-label">{collectionNavigationLabels.accessMatrix}</span>
        </NavLink>}
        {appContext?.canAccessRbacMatrix && <NavLink to="/admin/integrasi-api" onClick={onNavigate} className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`} title={collectionNavigationLabels.integrations}>
          <Database size={18} /> <span className="nav-label">{collectionNavigationLabels.integrations}</span>
        </NavLink>}
        {canAccessPhClosingData() && <NavLink to="/admin/data-hapus-buku" onClick={onNavigate} className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`} title={collectionNavigationLabels.phClosingData}>
          <Database size={18} /> <span className="nav-label">{collectionNavigationLabels.phClosingData}</span>
        </NavLink>}
        {appContext?.canViewAuditLog && <NavLink to="/audit-log" onClick={onNavigate} className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`} title={collectionNavigationLabels.auditLog}>
          <ScrollText size={18} /> <span className="nav-label">{collectionNavigationLabels.auditLog}</span>
        </NavLink>}
      </div>}

    </nav>
    <div className="sidebar-bottom">
      <Separator />
      <div className="sidebar-utility-row" aria-label="Kontrol aplikasi">
        <Button type="button" variant="outline" size="icon-sm" className="sidebar-utility-button" onClick={onToggleTheme} aria-label={themeIsDark ? 'Gunakan tema terang' : 'Gunakan tema gelap'} title={themeIsDark ? 'Tema terang' : 'Tema gelap'}>
          {themeIsDark ? <Sun size={15} /> : <Moon size={15} />}
        </Button>
        <Button type="button" variant="outline" size="icon-sm" className="sidebar-utility-button" onClick={onReload} aria-label="Muat ulang halaman" title="Muat ulang">
          <RefreshCw size={15} />
        </Button>
        <Button type="button" variant="outline" size="icon-sm" className="sidebar-utility-button sidebar-logout-button" onClick={onLogout} disabled={loggingOut} aria-label={loggingOut ? 'Sedang keluar' : 'Keluar'} title={loggingOut ? 'Sedang keluar' : 'Keluar'}>
          <LogOut size={15} />
        </Button>
      </div>
      <button className="sidebar-user" type="button" onClick={onProfile} aria-label="Lihat profil pengguna">
        <div className="user-avatar">{profileName.slice(0, 1).toUpperCase()}</div>
        <div className="sidebar-user-copy">
          <span className="sidebar-user-name">{profileName}</span>
          <span className="sidebar-user-role">{profileRole}</span>
        </div>
      </button>
    </div>
  </>
}

function pageLabel(pathname: string) {
  if (isCreditWorkspacePath(pathname)) {
    if (pathname.startsWith('/collection/kredit/kunjungan') || pathname.startsWith('/kredit/kunjungan')) {
      const segments = pathname.split('/').filter(Boolean)
      return { section: 'Kredit', title: pathname.startsWith('/kredit/') ? (segments[2] ? 'Detail Kunjungan Kredit' : collectionNavigationLabels.creditVisits) : (segments[3] ? 'Detail Kunjungan Kredit' : collectionNavigationLabels.creditVisits) }
    }
    const creditCollectionMatch = pathname.match(/^\/(?:collection\/)?(be|fe|sc)(?:\/|$)/) || pathname.match(/^\/kredit\/(be|fe|sc)(?:\/|$)/)
    if (creditCollectionMatch) {
      const line = creditCollectionMatch[1] as 'be' | 'fe' | 'sc'
      return { section: 'Kredit', title: lineInfo[line].label }
    }
    const item = [...creditMenuItems].reverse().find(({ path }) => pathname === path || (path !== '/credit' && pathname.startsWith(`${path}/`)))
    return { section: 'Kredit', title: item?.label || creditMenuItems[0].label }
  }
  const resolvedPathname = pathname.startsWith('/hapus-buku/account-handle')
    ? pathname.replace(/^\/hapus-buku/, '')
    : pathname === '/hapus-buku/janji-bayar' || pathname.startsWith('/hapus-buku/janji-bayar/')
      ? pathname.replace(/^\/hapus-buku\/janji-bayar/, '/collection/janji-bayar')
      : pathname.startsWith('/hapus-buku')
        ? pathname.replace(/^\/hapus-buku/, '/collection/hapus-buku')
        : pathname
  if (resolvedPathname === '/audit-log') return { section: 'Administrasi', title: 'Audit Log' }
  if (resolvedPathname === '/account-handle') return { section: 'Hapus Buku', title: 'Account Handle' }
  if (resolvedPathname === '/') return { section: 'Hapus Buku', title: collectionNavigationLabels.dashboard }
  const segments = resolvedPathname.split('/').filter(Boolean)
  if (segments[0] === 'account-handle' && segments[1] === 'ph') {
    if (segments.includes('riwayat')) return { section: 'Hapus Buku', title: 'Riwayat kunjungan' }
    if (segments.includes('kunjungan')) return { section: 'Hapus Buku', title: segments.includes('new') ? 'Catat kunjungan' : 'Detail kunjungan' }
    return { section: 'Hapus Buku', title: 'Detail debitur' }
  }
  if (segments[0] === 'setting_rbac') return { section: 'Administrasi', title: collectionNavigationLabels.accessMatrix }
  if (segments[0] === 'admin' && segments[1] === 'integrasi-api') return { section: 'Administrasi', title: collectionNavigationLabels.integrations }
  if (segments[0] === 'admin' && segments[1] === 'data-hapus-buku') return { section: 'Administrasi', title: collectionNavigationLabels.phClosingData }
  if (segments[0] === 'collection' && segments[1] === 'hapus-buku') {
    if (segments[2] === 'kunjungan') return { section: 'Hapus Buku', title: 'Rekap kunjungan PH' }
    if (segments[2] === 'laporan') return { section: 'Hapus Buku', title: collectionNavigationLabels.phReport }
    if (segments[2] === 'progres-mapping') return { section: 'Hapus Buku', title: segments[3] ? 'Rekening Mapping PH' : 'Progres Mapping PH' }
    if (segments[3] === 'kunjungan' && segments[4] === 'new') return { section: 'Hapus Buku', title: 'Catat kunjungan' }
    if (segments[3] === 'kunjungan' && segments[4]) return { section: 'Hapus Buku', title: 'Detail kunjungan' }
    if (segments[3] === 'riwayat') return { section: 'Hapus Buku', title: 'Riwayat kunjungan' }
    if (segments.length > 2) return { section: 'Hapus Buku', title: 'Detail debitur' }
    return { section: 'Penagihan', title: 'Hapus Buku' }
  }
  if (segments[0] === 'collection' && segments[1] === 'janji-bayar') return { section: 'Hapus Buku', title: 'Janji Bayar' }
  if (segments[0] === 'collection' && segments[1] === 'visits') {
    if (segments[2] === 'new') return { section: 'Hapus Buku', title: 'Form kunjungan' }
    if (segments.length > 2) return { section: 'Hapus Buku', title: 'Detail kunjungan' }
    return { section: 'Hapus Buku', title: 'Rekap kunjungan' }
  }
  const line = segments[1] as CollectionLine | undefined
  if (segments[0] === 'collection' && line && lineInfo[line]) {
    if (segments.includes('visit')) return { section: lineInfo[line].short, title: 'Form kunjungan' }
    if (segments.includes('activity')) return { section: lineInfo[line].short, title: 'Catat aktivitas' }
    if (segments.includes('history')) return { section: lineInfo[line].short, title: 'Riwayat aktivitas' }
    if (segments.length > 2) return { section: lineInfo[line].short, title: 'Detail debitur' }
    return { section: 'Penagihan', title: lineInfo[line].label }
  }
  return { section: 'Hapus Buku', title: 'Hapus Buku' }
}

function Sidebar({ compact = false, onProfile, onToggleTheme, onReload, onLogout, themeIsDark, loggingOut, profileName, profileRole }: { compact?: boolean } & Omit<SidebarNavigationProps, 'onNavigate'>) {
  const { pathname } = useLocation()
  const workspace = isAdminWorkspacePath(pathname) ? 'admin' : isCreditWorkspacePath(pathname) ? 'credit' : 'collection'
  return (
    <aside className={`app-sidebar${compact ? ' mobile-sidebar' : ''}`}>
      <div className="sidebar-brand-row">
        <div className="sidebar-brand"><Brand workspace={workspace} /></div>
      </div>
      <SidebarNavigation onProfile={onProfile} onToggleTheme={onToggleTheme} onReload={onReload} onLogout={onLogout} themeIsDark={themeIsDark} loggingOut={loggingOut} profileName={profileName} profileRole={profileRole} />
    </aside>
  )
}

function WorkspaceRail({ compact = false, onNavigate }: { compact?: boolean; onNavigate?: () => void }) {
  const { pathname } = useLocation()
  const { resolvedTheme } = useTheme()
  const creditActive = isCreditWorkspacePath(pathname)
  const adminActive = isAdminWorkspacePath(pathname)
  const collectionAvailable = collectionPhWorkspaceAvailable()
  const creditAvailable = hasCreditWorkspaceAccess()
  const adminAvailable = adminWorkspaceAvailable()
  const creditTarget = creditWorkspaceTarget()
  const collectionTarget = collectionPhWorkspaceTarget()
  const adminTarget = adminWorkspaceTarget()
  const logo = resolvedTheme === 'dark' ? darkVisitinLogo : lightVisitinLogo
  return <nav className={`workspace-rail${compact ? ' workspace-rail-compact' : ''}`} aria-label="Area Visitin">
      {!compact && <Link className="workspace-rail-brand" to={collectionAvailable ? collectionTarget : adminTarget} aria-label="Visitin"><img src={logo} alt="" /></Link>}
    <div className="workspace-rail-items">
      {collectionAvailable && <Link to={collectionTarget} onClick={onNavigate} className={`workspace-rail-item${!creditActive && !adminActive ? ' active' : ''}`} aria-current={!creditActive && !adminActive ? 'page' : undefined} title="Hapus Buku">
        <PanelsTopLeft size={19} /><span>Hapus Buku</span>
      </Link>}
      {creditAvailable && <Link to={creditTarget} onClick={onNavigate} className={`workspace-rail-item${creditActive ? ' active' : ''}`} aria-current={creditActive ? 'page' : undefined} title="Kredit">
        <Landmark size={19} /><span>Kredit</span>
      </Link>}
      {adminAvailable && <Link to={adminTarget} onClick={onNavigate} className={`workspace-rail-item${adminActive ? ' active' : ''}`} aria-current={adminActive ? 'page' : undefined} title="Administrasi">
        <Settings2 size={19} /><span>Admin</span>
      </Link>}
    </div>
  </nav>
}

function shouldShowWorkspaceRail() {
  return availableWorkspaceCount() > 1
}

export function AppShell() {
  const [mobileOpen, setMobileOpen] = useState(false)
  const [areaPickerOpen, setAreaPickerOpen] = useState(false)
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const [profileOpen, setProfileOpen] = useState(false)
  const [loggingOut, setLoggingOut] = useState(false)
  const [installPrompt, setInstallPrompt] = useState<InstallPromptEvent | null>(null)
  const [installGuideOpen, setInstallGuideOpen] = useState(false)
  const [isInstalled, setIsInstalled] = useState(isStandaloneApp)
  const [notificationOpen, setNotificationOpen] = useState(false)
  const [notificationLoading, setNotificationLoading] = useState(false)
  const [notificationError, setNotificationError] = useState('')
  const [ptpNotifications, setPtpNotifications] = useState<PhPtpNotification[]>([])
  const [notificationToday, setNotificationToday] = useState('')
  const [notificationAssignedOnly, setNotificationAssignedOnly] = useState(false)
  const { resolvedTheme, setTheme } = useTheme()
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const isCreditWorkspace = isCreditWorkspacePath(pathname)
  const isAdminWorkspace = isAdminWorkspacePath(pathname)
  const activeWorkspace = isAdminWorkspace ? 'admin' : isCreditWorkspace ? 'credit' : 'collection'
  const collectionTarget = collectionPhWorkspaceTarget()
  const canOpenCredit = hasCreditWorkspaceAccess()
  const canOpenCollection = collectionPhWorkspaceAvailable()
  const canOpenAdmin = adminWorkspaceAvailable()
  const showDemoNotice = demoIdentity.isPreview
    && !appContext?.auditLogOnly
    && !pathname.startsWith('/credit')
    && !pathname.startsWith('/admin/')
    && !pathname.startsWith('/kredit/')
    && !pathname.startsWith('/hapus-buku/')
    && pathname !== '/hapus-buku'
    && pathname !== '/hapus-buku/account-handle'
    && pathname !== '/setting_rbac'
    && pathname !== '/audit-log'
  const displayName = appContext?.user?.name || demoIdentity.name
  const displayRole = appContext?.user?.jobPosition || demoIdentity.jobPosition
  const initials = displayName.split(/\s+/).slice(0, 2).map((word) => word[0]).join('').toUpperCase()
  const canReadPtpNotifications = appContext?.authenticated === true
    && (appContext.menuAccess?.collection?.['hapus-buku'] === true || appContext.accountHandle?.ph === true)

  async function refreshPtpNotifications() {
    if (!canReadPtpNotifications) return
    setNotificationLoading(true)
    setNotificationError('')
    try {
      const result = await loadPhPtpNotifications((appContext?.basePath || '').replace(/\/$/, ''))
      setPtpNotifications(result.items)
      setNotificationToday(result.today)
      setNotificationAssignedOnly(result.assigned_only)
    } catch (error) {
      setNotificationError(error instanceof Error ? error.message : 'Notifikasi janji PTP gagal dimuat.')
    } finally {
      setNotificationLoading(false)
    }
  }

  function changeNotificationOpen(open: boolean) {
    setNotificationOpen(open)
    if (open) void refreshPtpNotifications()
  }

  useEffect(() => {
    if (canReadPtpNotifications) void refreshPtpNotifications()
  }, [canReadPtpNotifications, appContext?.basePath])

  useEffect(() => {
    const themeColor = resolvedTheme === 'dark' ? '#1b1b1b' : '#fbfbfb'
    const currentThemeColor = document.querySelector('meta[name="theme-color"]')
    const nextThemeColor = document.createElement('meta')
    nextThemeColor.name = 'theme-color'
    nextThemeColor.content = themeColor
    if (currentThemeColor) currentThemeColor.replaceWith(nextThemeColor)
    else document.head.append(nextThemeColor)
  }, [resolvedTheme])

  useEffect(() => {
    const basePath = (appContext?.basePath || '').replace(/\/+$/, '')
    if ('serviceWorker' in navigator) {
      void navigator.serviceWorker.register(`${basePath}/sw.js`, { scope: `${basePath}/` }).catch(() => undefined)
    }

    const captureInstallPrompt = (event: Event) => {
      event.preventDefault()
      setInstallPrompt(event as InstallPromptEvent)
    }
    const markInstalled = () => {
      setIsInstalled(true)
      setInstallPrompt(null)
    }

    window.addEventListener('beforeinstallprompt', captureInstallPrompt)
    window.addEventListener('appinstalled', markInstalled)
    return () => {
      window.removeEventListener('beforeinstallprompt', captureInstallPrompt)
      window.removeEventListener('appinstalled', markInstalled)
    }
  }, [])

  async function installVisitin() {
    if (isInstalled) {
      toast.info('Visitin sudah terpasang di perangkat ini.')
      return
    }
    if (!installPrompt) {
      setInstallGuideOpen(true)
      return
    }

    try {
      await installPrompt.prompt()
      const choice = await installPrompt.userChoice
      if (choice.outcome === 'accepted') {
        setIsInstalled(true)
        toast.success('Visitin berhasil ditambahkan ke layar utama.')
      }
    } catch {
      setInstallGuideOpen(true)
    } finally {
      setInstallPrompt(null)
    }
  }

  async function logout() {
    setLoggingOut(true)
    const basePath = (appContext?.basePath || '').replace(/\/$/, '')

    try {
    const response = await fetch(`${basePath}/index.php?url=api/index&action=logout`, {
        method: 'POST',
        credentials: 'include',
        headers: { Accept: 'application/json' },
      })
      const result = await response.json().catch(() => null) as { status?: number; message?: string } | null

      if (!response.ok || result?.status !== 200) {
        throw new Error(result?.message || 'Sesi belum dapat ditutup. Coba lagi.')
      }

      window.location.assign(`${basePath}/login`)
    } catch (error) {
      toast.error('Logout gagal', {
        description: error instanceof Error ? error.message : 'Periksa koneksi lalu coba lagi.',
      })
      setLoggingOut(false)
    }
  }

  const profileFields: [string, string][] = [
    ['Kode kantor', appContext?.user?.officeCode || '—'],
    ['ID pegawai', appContext?.user?.employeeId || '—'],
    ['Email', appContext?.user?.email || '—'],
    ['Telepon', appContext?.user?.phone || '—'],
    ['Nama kantor', appContext?.user?.branchName || '—'],
    ['Kode unit kerja', appContext?.user?.unitCode || '—'],
    ['Unit kerja', appContext?.user?.unit || '—'],
    ['Jabatan', appContext?.user?.jobPosition || '—'],
    ['Level', appContext?.user?.level || '—'],
    ['Kelompok jabatan', appContext?.user?.group || '—'],
    ['Role aplikasi', appContext?.user?.role || '—'],
    ['Hak akses', appContext?.user?.permissions?.length ? appContext.user.permissions.join(', ') : '—'],
  ]

  return (
    <div className={`app-frame${sidebarCollapsed ? ' sidebar-collapsed' : ''}${appContext?.auditLogOnly ? ' workspace-audit-only' : isAdminWorkspace ? ' workspace-admin' : isCreditWorkspace ? ' workspace-credit' : ' workspace-collection'}${!appContext?.auditLogOnly && !shouldShowWorkspaceRail() ? ' workspace-rail-hidden' : ''}`}>
      {!appContext?.auditLogOnly && shouldShowWorkspaceRail() && <WorkspaceRail />}
      <Sidebar profileName={displayName} profileRole={displayRole} onProfile={() => setProfileOpen(true)} onToggleTheme={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')} themeIsDark={resolvedTheme === 'dark'} onReload={() => window.location.reload()} onLogout={() => void logout()} loggingOut={loggingOut} />
      <div className="app-main-column">
        <header className="app-topbar">
          <div className="mobile-topbar">
            <div className="mobile-navigation-pill">
              <Button type="button" variant="ghost" size="icon" className="mobile-back-button" aria-label="Kembali" onClick={() => window.history.length > 1 ? navigate(-1) : navigate(activeWorkspace === 'credit' ? creditWorkspaceTarget() : activeWorkspace === 'admin' ? adminWorkspaceTarget() : collectionTarget)}>
                <ChevronLeft size={21} />
              </Button>
              {!appContext?.auditLogOnly && availableWorkspaceCount() > 1 && <>
                <span className="mobile-navigation-divider" aria-hidden="true" />
                <Button type="button" variant="ghost" size="icon" className="mobile-area-switch" onClick={() => setAreaPickerOpen(true)} aria-haspopup="dialog" aria-label={`Pilih area. Saat ini ${activeWorkspace === 'credit' ? 'Kredit' : activeWorkspace === 'admin' ? 'Administrasi' : 'Hapus Buku'}`}>
                  <ArrowLeftRight size={17} />
                </Button>
              </>}
            </div>
          </div>
          <div className="topbar-heading">
            {!appContext?.auditLogOnly && <Button type="button" variant="ghost" size="icon-sm" className="sidebar-collapse-trigger topbar-sidebar-collapse-trigger" onClick={() => setSidebarCollapsed((value) => !value)} aria-expanded={!sidebarCollapsed} aria-label={sidebarCollapsed ? 'Buka sidebar' : 'Ciutkan sidebar'} title={sidebarCollapsed ? 'Buka sidebar' : 'Ciutkan sidebar'}>
              {sidebarCollapsed ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
            </Button>}
            <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
              <SheetTrigger asChild>
                <Button variant="outline" size="icon" className="mobile-menu-trigger" aria-label="Buka menu"><Menu size={18} /></Button>
              </SheetTrigger>
              <SheetContent side="bottom" className="mobile-nav-sheet mobile-menu-sheet" showCloseButton={false}>
                <SheetTitle className="sr-only">Menu {isCreditWorkspace ? 'Kredit' : isAdminWorkspace ? 'Administrasi' : 'Hapus Buku'}</SheetTitle>
                <SidebarNavigation
                  onNavigate={() => setMobileOpen(false)}
                  onProfile={() => { setProfileOpen(true); setMobileOpen(false) }}
                  onToggleTheme={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')}
                  themeIsDark={resolvedTheme === 'dark'}
                  onReload={() => window.location.reload()}
                  onLogout={() => void logout()}
                  loggingOut={loggingOut}
                  profileName={displayName}
                  profileRole={displayRole}
                />
              </SheetContent>
            </Sheet>
            <div className="topbar-page-label" aria-label={`Halaman ${pageLabel(pathname).title}`}>
              <AppBreadcrumb />
            </div>
          </div>
          <div className="topbar-actions">
            <Button type="button" variant="ghost" size="sm" className="pwa-install-button" aria-label="Unduh PWA Visitin" title="Unduh PWA Visitin" onClick={() => void installVisitin()}>
              <Download size={15} /><span className="pwa-install-label">Unduh PWA</span>
            </Button>
            {appContext?.creditAccess?.canInput && <Button asChild variant="ghost" size="sm" className="credit-global-create">
              <Link to="/credit/referrals?new=1" aria-label="Input prospek"><Plus size={15} /><span>Input Prospek</span></Link>
            </Button>}
            <Popover open={notificationOpen} onOpenChange={changeNotificationOpen}>
              <PopoverTrigger asChild><Button type="button" variant="ghost" size="icon" className="notification-button" aria-label={`Buka notifikasi${ptpNotifications.length ? `, ${ptpNotifications.length} janji PTP` : ''}`}><Bell size={17} />{ptpNotifications.length > 0 && <Badge variant="destructive" className="notification-count" aria-hidden="true">{ptpNotifications.length > 99 ? '99+' : ptpNotifications.length}</Badge>}</Button></PopoverTrigger>
              <PopoverContent align="end" className="notification-popover ptp-notification-popover">
                <div className="ptp-notification-heading"><div><strong>Janji PTP</strong><span>Pengingat H-3 sampai hari H</span></div><Button type="button" variant="ghost" size="icon-sm" aria-label="Muat ulang notifikasi" onClick={() => void refreshPtpNotifications()} disabled={notificationLoading}><RefreshCw size={14} className={notificationLoading ? 'animate-spin' : ''} /></Button></div>
                {notificationLoading && <p role="status">Memuat pengingat…</p>}
                {!notificationLoading && notificationError && <div className="ptp-notification-empty" role="alert"><p>{notificationError}</p><Button type="button" variant="outline" size="sm" onClick={() => void refreshPtpNotifications()}>Coba lagi</Button></div>}
                {!notificationLoading && !notificationError && !canReadPtpNotifications && <p>Pengingat belum tersedia untuk cakupan akses akun ini.</p>}
                {!notificationLoading && !notificationError && canReadPtpNotifications && ptpNotifications.length === 0 && <p>Tidak ada janji PTP dalam tiga hari ke depan.</p>}
                {!notificationLoading && !notificationError && ptpNotifications.length > 0 && <div className="ptp-notification-list">{ptpNotifications.map((item) => {
                  const days = daysUntilDate(item.tanggal_janji, notificationToday)
                  const params = new URLSearchParams({ created: item.closing_date, actual_date: notificationToday })
                  const href = notificationAssignedOnly
                    ? `/hapus-buku/account-handle/ph/${encodeURIComponent(item.nomor_rekening)}?${params.toString()}`
                    : `/hapus-buku/${encodeURIComponent(item.nomor_rekening)}?${params.toString()}`
                  return <Link key={`${item.visit_id}-${item.nomor_rekening}`} to={href} className="ptp-notification-item" onClick={() => setNotificationOpen(false)}>
                    <span className={`ptp-notification-due${days === 0 ? ' is-today' : ''}`}>{promiseDueLabel(days)}</span>
                    <span className="ptp-notification-copy"><strong>{item.nama_nasabah || item.nomor_rekening}</strong><small>{item.nomor_rekening} · {item.kode_kantor}{item.nama_kantor ? ` ${item.nama_kantor}` : ''}</small><small>Janji {formatPhDate(item.tanggal_janji)} · {formatPhCurrency(item.nominal_janji)}</small><small>Petugas: {item.employee_name || item.employee_id}</small></span>
                  </Link>
                })}</div>}
              </PopoverContent>
            </Popover>
          </div>
        </header>

        <main className="app-content">
          {showDemoNotice && <div className="demo-alert" role="note">
            <div className="demo-alert-icon"><Info size={16} /></div>
            <div><strong>Data contoh · Belum terhubung ke API</strong><span>Debitur dan aktivitas di halaman ini adalah simulasi, bukan data operasional.</span></div>
            <Badge variant="secondary" className="demo-only-badge">Simulasi</Badge>
          </div>}
          <Outlet />
        </main>
      </div>
      <Dialog open={areaPickerOpen} onOpenChange={setAreaPickerOpen}>
        <DialogContent className="mobile-area-dialog">
          <DialogHeader>
            <DialogTitle>Pilih area</DialogTitle>
            <DialogDescription>Pindah ke ruang kerja yang ingin kamu buka.</DialogDescription>
          </DialogHeader>
          <div className="mobile-area-options">
            {canOpenCollection && <Button asChild type="button" variant={activeWorkspace === 'collection' ? 'secondary' : 'outline'} className="mobile-area-option" aria-current={activeWorkspace === 'collection' ? 'page' : undefined}>
              <Link to={collectionTarget} onClick={() => setAreaPickerOpen(false)}><PanelsTopLeft size={18} /><span>Hapus Buku</span>{activeWorkspace === 'collection' && <span className="mobile-area-current">Aktif</span>}</Link>
            </Button>}
            {canOpenCredit && <Button asChild type="button" variant={activeWorkspace === 'credit' ? 'secondary' : 'outline'} className="mobile-area-option" aria-current={activeWorkspace === 'credit' ? 'page' : undefined}>
              <Link to={creditWorkspaceTarget()} onClick={() => setAreaPickerOpen(false)}><Landmark size={18} /><span>Kredit</span>{activeWorkspace === 'credit' && <span className="mobile-area-current">Aktif</span>}</Link>
            </Button>}
            {canOpenAdmin && <Button asChild type="button" variant={activeWorkspace === 'admin' ? 'secondary' : 'outline'} className="mobile-area-option" aria-current={activeWorkspace === 'admin' ? 'page' : undefined}>
              <Link to={adminWorkspaceTarget()} onClick={() => setAreaPickerOpen(false)}><Settings2 size={18} /><span>Administrasi</span>{activeWorkspace === 'admin' && <span className="mobile-area-current">Aktif</span>}</Link>
            </Button>}
          </div>
        </DialogContent>
      </Dialog>
      {!appContext?.auditLogOnly && <nav className="mobile-bottom-nav" aria-label="Navigasi utama">
        <div className="mobile-bottom-nav-inner">
          {isAdminWorkspace ? <>
            {appContext?.canAccessRbacMatrix && <NavLink to="/setting_rbac" className={({ isActive }) => `mobile-bottom-link${isActive ? ' active' : ''}`}><Settings2 size={19} /><span>Akses Menu</span></NavLink>}
            {canAccessPhClosingData() && <NavLink to="/admin/data-hapus-buku" className={({ isActive }) => `mobile-bottom-link${isActive ? ' active' : ''}`}><Database size={19} /><span>Data PH</span></NavLink>}
            {appContext?.canViewAuditLog && <NavLink to="/audit-log" className={({ isActive }) => `mobile-bottom-link${isActive ? ' active' : ''}`}><ScrollText size={19} /><span>Audit Log</span></NavLink>}
          </> : isCreditWorkspace ? <>
            {hasCreditWorkflowAccessExceptInput() && <NavLink to="/credit" end className={({ isActive }) => `mobile-bottom-link${isActive ? ' active' : ''}`}><LayoutDashboard size={19} /><span>Ringkasan</span></NavLink>}
            {appContext?.creditAccess?.canViewReferrals && <NavLink to="/credit/referrals" className={({ isActive }) => `mobile-bottom-link${isActive ? ' active' : ''}`}><BriefcaseBusiness size={19} /><span>Prospek</span></NavLink>}
            {appContext?.creditAccess?.canInput && !hasCreditWorkflowAccessExceptInput() && <NavLink to="/credit/referrals?new=1" className={({ isActive }) => `mobile-bottom-link${isActive ? ' active' : ''}`}><BriefcaseBusiness size={19} /><span>Input Prospek</span></NavLink>}
            {appContext?.creditAccess?.canViewPipeline && <NavLink to="/credit/pipeline" className={({ isActive }) => `mobile-bottom-link${isActive ? ' active' : ''}`}><Landmark size={19} /><span>Pipeline</span></NavLink>}
            {!hasCreditWorkflowAccess() && canViewCreditCollectionVisit() && <NavLink to="/kredit/kunjungan" className={({ isActive }) => `mobile-bottom-link${isActive ? ' active' : ''}`}><ClipboardClock size={19} /><span>Rekap Kredit</span></NavLink>}
            {!hasCreditWorkflowAccess() && !canViewCreditCollectionVisit() && visibleCreditCollectionLines()[0] && <NavLink to={`/kredit/${visibleCreditCollectionLines()[0]}`} className={({ isActive }) => `mobile-bottom-link${isActive ? ' active' : ''}`}><Landmark size={19} /><span>{lineInfo[visibleCreditCollectionLines()[0]].short}</span></NavLink>}
          </> : <>
            {appContext?.menuAccess?.dashboard !== false && <NavLink to="/" end className={({ isActive }) => `mobile-bottom-link${isActive ? ' active' : ''}`}><LayoutDashboard size={19} /><span>Dashboard</span></NavLink>}
            {appContext?.menuAccess?.phVisits !== false && <NavLink to="/hapus-buku/kunjungan" className={({ isActive }) => `mobile-bottom-link${isActive ? ' active' : ''}`}><ClipboardClock size={19} /><span>Rekap kunjungan PH</span></NavLink>}
            {appContext?.menuAccess?.phPromises === true && <NavLink to="/hapus-buku/janji-bayar" className={({ isActive }) => `mobile-bottom-link${isActive ? ' active' : ''}`}><CalendarClock size={19} /><span>Janji Bayar</span></NavLink>}
            {appContext?.menuAccess?.phMappingProgress !== false && <NavLink to="/hapus-buku/progres-mapping" className={({ isActive }) => `mobile-bottom-link${isActive ? ' active' : ''}`}><UsersRound size={19} /><span>Progres Mapping PH</span></NavLink>}
            {appContext?.menuAccess?.collection?.['hapus-buku'] !== false && <NavLink to="/hapus-buku" className={() => `mobile-bottom-link${pathname === '/hapus-buku' || (pathname.startsWith('/hapus-buku/') && !pathname.includes('/kunjungan') && !pathname.includes('/progres-mapping') && !pathname.includes('/laporan') && !pathname.includes('/janji-bayar') && !pathname.includes('/hapus-buku/account-handle')) ? ' active' : ''}`}><HandCoins size={19} /><span>Hapus Buku</span></NavLink>}
          </>}
          <button type="button" className="mobile-bottom-link" onClick={() => setMobileOpen(true)} aria-label="Buka menu lainnya"><MoreHorizontal size={19} /><span>Lainnya</span></button>
        </div>
      </nav>}
      <Dialog open={profileOpen} onOpenChange={setProfileOpen}>
        <DialogContent className="profile-dialog">
          <DialogHeader>
            <DialogTitle>Profil pengguna</DialogTitle>
          <DialogDescription>Informasi lengkap dari profil SSO pada sesi ini.</DialogDescription>
          </DialogHeader>
          <div className="profile-dialog-identity">
            <span className="user-avatar profile-avatar">{initials}</span>
            <div><strong>{displayName}</strong><span>{displayRole}</span></div>
          </div>
          <dl className="profile-detail-list">
            {profileFields.map(([label, value]) => (
              <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
            ))}
          </dl>
          {demoIdentity.isPreview && <Badge variant="outline" className="profile-preview-badge">Pratinjau identitas lokal</Badge>}
        </DialogContent>
      </Dialog>
      <Dialog open={installGuideOpen} onOpenChange={setInstallGuideOpen}>
        <DialogContent className="pwa-install-dialog">
          <DialogHeader>
            <DialogTitle>Tambahkan Visitin ke layar utama</DialogTitle>
            <DialogDescription>Shortcut Visitin akan tampil seperti aplikasi di perangkat Anda.</DialogDescription>
          </DialogHeader>
          {isInstalled ? (
            <p className="pwa-install-note">Visitin sudah terpasang. Buka ikon Visitin dari layar utama perangkat.</p>
          ) : isAppleMobileDevice() ? (
            <ol className="pwa-install-steps">
              <li>Tekan tombol <strong>Bagikan</strong> di browser.</li>
              <li>Pilih <strong>Tambahkan ke Layar Utama</strong>.</li>
              <li>Tekan <strong>Tambah</strong> untuk menyimpan shortcut Visitin.</li>
            </ol>
          ) : /Android/i.test(navigator.userAgent) ? (
            <ol className="pwa-install-steps">
              <li>Buka menu <strong>⋮</strong> pada browser.</li>
              <li>Pilih <strong>Install app</strong> atau <strong>Tambahkan ke layar utama</strong>.</li>
              <li>Konfirmasi pemasangan Visitin.</li>
            </ol>
          ) : (
            <p className="pwa-install-note">Buka Visitin dari browser di HP untuk menambahkan shortcut ke layar utama.</p>
          )}
          <Button type="button" variant="outline" className="pwa-install-close" onClick={() => setInstallGuideOpen(false)}>Mengerti</Button>
        </DialogContent>
      </Dialog>
    </div>
  )
}
