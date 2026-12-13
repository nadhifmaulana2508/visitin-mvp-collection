import { useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import {
  Archive,
  BriefcaseBusiness,
  ChartNoAxesCombined,
  ChevronDown,
  CircleHelp,
  ClipboardList,
  ClipboardClock,
  HandCoins,
  Info,
  LayoutDashboard,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  MapPinned,
  ShieldAlert,
  Sun,
  Moon,
  Monitor,
  Settings2,
  ScrollText,
  UserRound,
  UsersRound,
} from 'lucide-react'
import { useTheme } from 'next-themes'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Separator } from '@/components/ui/separator'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet'
import { appContext, demoIdentity } from '@/lib/app-context'
import { lineInfo, type CollectionLine } from '@/lib/demo-data'

const collectionLinks: { line: CollectionLine; icon: typeof Archive }[] = [
  { line: 'hapus-buku', icon: Archive },
  { line: 'be', icon: ShieldAlert },
  { line: 'fe', icon: ClipboardList },
  { line: 'sc', icon: HandCoins },
]

function Brand() {
  return (
    <div className="brand-lockup">
      <div className="brand-mark" aria-hidden="true"><MapPinned size={19} strokeWidth={2.2} /></div>
      <div className="brand-copy">
        <span className="brand-name">Visitin</span>
        <span className="brand-subtitle">Collection</span>
      </div>
    </div>
  )
}

function SidebarNavigation({ onNavigate, onProfile, profileName, profileRole }: { onNavigate?: () => void; onProfile?: () => void; profileName: string; profileRole: string }) {
  const menuAccess = appContext?.menuAccess
  const hasAccountHandle = appContext?.accountHandle?.ph === true
  const auditLogOnly = appContext?.auditLogOnly === true
  const visibleCollectionLinks = collectionLinks.filter(({ line }) => menuAccess?.collection?.[line] !== false)
  const canViewCreditVisits = !menuAccess?.collection || ['be', 'fe', 'sc'].some((line) => menuAccess.collection?.[line as 'be' | 'fe' | 'sc'] !== false)
  const canViewMappingProgress = menuAccess?.phMappingProgress !== false
  return (
    <nav className="sidebar-nav" aria-label="Navigasi utama">
      {auditLogOnly && <div className="nav-group">
        <span className="nav-group-label">Keamanan</span>
        <NavLink to="/audit-log" onClick={onNavigate} className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`} title="Audit Log">
          <ScrollText size={18} /> <span className="nav-label">Audit Log</span>
        </NavLink>
        <a className="nav-link" href={`${(appContext?.basePath || '').replace(/\/$/, '')}/home`} title="Kembali ke aplikasi">
          <LayoutDashboard size={18} /> <span className="nav-label">Kembali ke aplikasi</span>
        </a>
      </div>}

      {!auditLogOnly && (menuAccess?.dashboard !== false || hasAccountHandle) && <div className="nav-group">
        <span className="nav-group-label">Ruang kerja</span>
        {menuAccess?.dashboard !== false && <NavLink to="/" end onClick={onNavigate} className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`} title="Ringkasan">
          <LayoutDashboard size={18} /> <span className="nav-label">Ringkasan</span>
        </NavLink>}
        {hasAccountHandle && <NavLink to="/account-handle" onClick={onNavigate} className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`} title="Account Handle">
          <BriefcaseBusiness size={18} /> <span className="nav-label">Account Handle</span>
        </NavLink>}
      </div>}

      {!auditLogOnly && (menuAccess?.phVisits !== false || canViewCreditVisits || canViewMappingProgress) && <div className="nav-group">
        <span className="nav-group-label">Aktivitas</span>
        {menuAccess?.phVisits !== false && <NavLink to="/collection/hapus-buku/kunjungan" onClick={onNavigate} className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`} title="Rekap kunjungan PH">
          <ClipboardClock size={18} /> <span className="nav-label">Rekap kunjungan PH</span>
        </NavLink>}
        {canViewCreditVisits && <NavLink to="/collection/kredit/kunjungan" onClick={onNavigate} className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`} title="Rekap Kunjungan Kredit">
          <ClipboardClock size={18} /> <span className="nav-label">Rekap Kunjungan Kredit</span>
        </NavLink>}
        {canViewMappingProgress && <NavLink to="/collection/hapus-buku/progres-mapping" onClick={onNavigate} className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`} title="Progres Mapping PH">
          <UsersRound size={18} /> <span className="nav-label">Progres Mapping PH</span>
        </NavLink>}
      </div>}

      {!auditLogOnly && visibleCollectionLinks.length > 0 && <div className="nav-group">
        <div className="nav-group-heading">
          <span className="nav-group-label">Penagihan</span>
          <span className="nav-group-count">{visibleCollectionLinks.length}</span>
        </div>
        {visibleCollectionLinks.map(({ line, icon: Icon }) => (
          <NavLink key={line} to={`/collection/${line}`} onClick={onNavigate} className={({ isActive }) => `nav-link collection-nav-link${isActive ? ' active' : ''}`} title={lineInfo[line].label}>
            <Icon size={18} />
            <span className="nav-label">{lineInfo[line].label}</span>
          </NavLink>
        ))}
      </div>}

      {!auditLogOnly && <div className="nav-group nav-upcoming">
        <span className="nav-group-label">Tahap berikutnya</span>
        <div className="nav-link is-disabled" aria-disabled="true" title="Prospek · MVP 2">
          <UsersRound size={18} /> <span className="nav-label">Prospek</span><span className="nav-coming">MVP 2</span>
        </div>
        <div className="nav-link is-disabled" aria-disabled="true" title="Pipeline · MVP 3">
          <ChartNoAxesCombined size={18} /> <span className="nav-label">Pipeline</span><span className="nav-coming">MVP 3</span>
        </div>
      </div>}

      {!auditLogOnly && appContext?.canManageRbac && <div className="nav-group">
        <span className="nav-group-label">Administrasi</span>
        <a className="nav-link" href={`${(appContext.basePath || '').replace(/\/$/, '')}/setting_rbac`} onClick={onNavigate} title="Matrix Akses Menu">
          <Settings2 size={18} /> <span className="nav-label">Matrix Akses Menu</span>
        </a>
      </div>}

      {!auditLogOnly && appContext?.canViewAuditLog && <div className="nav-group">
        <span className="nav-group-label">Keamanan</span>
        <NavLink to="/audit-log" onClick={onNavigate} className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`} title="Audit Log">
          <ScrollText size={18} /> <span className="nav-label">Audit Log</span>
        </NavLink>
      </div>}

      <div className="sidebar-bottom">
        <Separator />
        <div className="sidebar-help"><CircleHelp size={17} /><span className="nav-label">Pusat bantuan</span></div>
        <button className="sidebar-user" type="button" onClick={onProfile} aria-label="Lihat profil pengguna">
          <div className="user-avatar">{profileName.slice(0, 1).toUpperCase()}</div>
          <div className="sidebar-user-copy">
            <span className="sidebar-user-name">{profileName}</span>
            <span className="sidebar-user-role">{profileRole}</span>
          </div>
        </button>
      </div>
    </nav>
  )
}

function pageLabel(pathname: string) {
  if (pathname === '/audit-log') return { section: 'Keamanan', title: 'Audit Log' }
  if (pathname === '/account-handle') return { section: 'Ruang kerja', title: 'Account Handle' }
  if (pathname === '/') return { section: 'Ruang kerja', title: 'Ringkasan' }
  const segments = pathname.split('/').filter(Boolean)
  if (segments[0] === 'account-handle' && segments[1] === 'ph') {
    if (segments.includes('riwayat')) return { section: 'Account Handle · PH', title: 'Riwayat kunjungan' }
    if (segments.includes('kunjungan')) return { section: 'Account Handle · PH', title: segments.includes('new') ? 'Catat kunjungan' : 'Detail kunjungan' }
    return { section: 'Account Handle · PH', title: 'Detail debitur' }
  }
  if (segments[0] === 'setting_rbac') return { section: 'Administrasi', title: 'Matrix Akses Menu' }
  if (segments[0] === 'collection' && segments[1] === 'hapus-buku') {
    if (segments[2] === 'kunjungan') return { section: 'Hapus Buku', title: 'Rekap kunjungan PH' }
    if (segments[2] === 'progres-mapping') return { section: 'Aktivitas', title: segments[3] ? 'Rekening Mapping PH' : 'Progres Mapping PH' }
    if (segments[3] === 'kunjungan' && segments[4] === 'new') return { section: 'Hapus Buku', title: 'Catat kunjungan' }
    if (segments[3] === 'kunjungan' && segments[4]) return { section: 'Hapus Buku', title: 'Detail kunjungan' }
    if (segments[3] === 'riwayat') return { section: 'Hapus Buku', title: 'Riwayat kunjungan' }
    if (segments.length > 2) return { section: 'Hapus Buku', title: 'Detail debitur' }
    return { section: 'Penagihan', title: 'Hapus Buku' }
  }
  if (segments[0] === 'collection' && segments[1] === 'kredit' && segments[2] === 'kunjungan') {
    return { section: 'Aktivitas', title: segments[3] ? 'Detail Kunjungan Kredit' : 'Rekap Kunjungan Kredit' }
  }
  if (segments[0] === 'collection' && segments[1] === 'visits') {
    if (segments[2] === 'new') return { section: 'Aktivitas', title: 'Form kunjungan' }
    if (segments.length > 2) return { section: 'Aktivitas', title: 'Detail kunjungan' }
    return { section: 'Aktivitas', title: 'Rekap kunjungan' }
  }
  const line = segments[1] as CollectionLine | undefined
  if (segments[0] === 'collection' && line && lineInfo[line]) {
    if (segments.includes('visit')) return { section: lineInfo[line].short, title: 'Form kunjungan' }
    if (segments.includes('activity')) return { section: lineInfo[line].short, title: 'Catat aktivitas' }
    if (segments.includes('history')) return { section: lineInfo[line].short, title: 'Riwayat aktivitas' }
    if (segments.length > 2) return { section: lineInfo[line].short, title: 'Detail debitur' }
    return { section: 'Penagihan', title: lineInfo[line].label }
  }
  return { section: 'Visitin', title: 'Collection' }
}

function Sidebar({ compact = false, collapsed = false, onToggleCollapse, onProfile, profileName, profileRole }: { compact?: boolean; collapsed?: boolean; onToggleCollapse?: () => void; onProfile?: () => void; profileName: string; profileRole: string }) {
  return (
    <aside className={`app-sidebar${compact ? ' mobile-sidebar' : ''}`}>
      <div className="sidebar-brand-row">
        <div className="sidebar-brand"><Brand /></div>
        {!compact && <Button variant="ghost" size="icon-sm" className="sidebar-collapse-trigger" onClick={onToggleCollapse} aria-expanded={!collapsed} aria-label={collapsed ? 'Buka sidebar' : 'Ciutkan sidebar'} title={collapsed ? 'Buka sidebar' : 'Ciutkan sidebar'}>
          {collapsed ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
        </Button>}
      </div>
      <SidebarNavigation onProfile={onProfile} profileName={profileName} profileRole={profileRole} />
    </aside>
  )
}

export function AppShell() {
  const [mobileOpen, setMobileOpen] = useState(false)
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const [profileOpen, setProfileOpen] = useState(false)
  const [loggingOut, setLoggingOut] = useState(false)
  const { theme, setTheme } = useTheme()
  const { pathname } = useLocation()
  const showDemoNotice = !appContext?.auditLogOnly
    && !pathname.startsWith('/collection/')
    && pathname !== '/account-handle'
    && pathname !== '/setting_rbac'
    && pathname !== '/audit-log'
  const currentPage = pageLabel(pathname)
  const displayName = appContext?.user?.name || demoIdentity.name
  const displayRole = appContext?.user?.jobPosition || demoIdentity.jobPosition
  const initials = displayName.split(/\s+/).slice(0, 2).map((word) => word[0]).join('').toUpperCase()

  async function logout() {
    setLoggingOut(true)
    const basePath = (appContext?.basePath || '').replace(/\/$/, '')

    try {
      const response = await fetch(`${basePath}/api/?action=logout`, {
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
    <div className={`app-frame${sidebarCollapsed ? ' sidebar-collapsed' : ''}`}>
      <Sidebar collapsed={sidebarCollapsed} onToggleCollapse={() => setSidebarCollapsed((value) => !value)} profileName={displayName} profileRole={displayRole} onProfile={() => setProfileOpen(true)} />
      <div className="app-main-column">
        <header className="app-topbar">
          <div className="topbar-heading">
            <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
              <SheetTrigger asChild>
                <Button variant="outline" size="icon" className="mobile-menu-trigger" aria-label="Buka menu"><Menu size={18} /></Button>
              </SheetTrigger>
              <SheetContent side="left" className="mobile-nav-sheet">
                <SheetHeader className="mobile-sheet-header">
                  <SheetTitle><Brand /></SheetTitle>
                  <SheetDescription>Menu penagihan</SheetDescription>
                </SheetHeader>
                <SidebarNavigation
                  onNavigate={() => setMobileOpen(false)}
                  onProfile={() => { setProfileOpen(true); setMobileOpen(false) }}
                  profileName={displayName}
                  profileRole={displayRole}
                />
              </SheetContent>
            </Sheet>
            <div className="topbar-page-label">
              <span className="topbar-eyebrow">{currentPage.section}</span>
              <span className="topbar-title">{currentPage.title}</span>
            </div>
          </div>
          <div className="topbar-actions">
            <Badge variant="outline" className="environment-badge"><span className="environment-dot" /> {appContext?.auditLogOnly ? 'Production' : 'Pratinjau lokal'}</Badge>
            <Separator orientation="vertical" className="topbar-divider" />
            <DropdownMenu modal={false}>
              <DropdownMenuTrigger asChild>
                <button className="topbar-user-trigger" type="button" aria-label={`Buka menu profil ${displayName}`}>
                  <span className="user-avatar topbar-avatar">{initials}</span>
                  <span className="topbar-user-copy"><span>{displayName}</span><small>{displayRole}</small></span>
                  <ChevronDown className="profile-chevron" size={14} />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="profile-menu">
                <DropdownMenuLabel className="profile-menu-heading">
                  <span className="profile-menu-name">{displayName}</span>
                  <span className="profile-menu-caption">{displayRole}</span>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => setProfileOpen(true)}><UserRound /> Profil pengguna</DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuLabel>Tema</DropdownMenuLabel>
                <DropdownMenuRadioGroup value={theme || 'system'} onValueChange={setTheme}>
                  <DropdownMenuRadioItem value="light"><Sun /> Terang</DropdownMenuRadioItem>
                  <DropdownMenuRadioItem value="dark"><Moon /> Gelap</DropdownMenuRadioItem>
                  <DropdownMenuRadioItem value="system"><Monitor /> Ikuti perangkat</DropdownMenuRadioItem>
                </DropdownMenuRadioGroup>
                <DropdownMenuSeparator />
                <DropdownMenuItem variant="destructive" disabled={loggingOut} onSelect={() => void logout()}>
                  <LogOut /> {loggingOut ? 'Sedang keluar…' : 'Keluar'}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>

        <main className="app-content">
          {showDemoNotice && <div className="demo-alert" role="note">
            <div className="demo-alert-icon"><Info size={16} /></div>
            <div><strong>Data contoh · Belum terhubung ke API</strong><span>Debitur dan aktivitas di halaman ini adalah simulasi, bukan data operasional.</span></div>
            <Badge variant="secondary" className="demo-only-badge">Simulasi</Badge>
          </div>}
          <Outlet />
          <footer className="app-footer"><span>Visitin Collection</span><span>{appContext?.auditLogOnly ? 'Waktu Asia/Jakarta (WIB)' : 'UI MVP 1 · Penagihan'}</span></footer>
        </main>
      </div>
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
    </div>
  )
}
