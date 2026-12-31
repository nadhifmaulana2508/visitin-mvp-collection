import { Link, useLocation } from 'react-router-dom'
import { ChevronRight, Database, LayoutDashboard, PanelsTopLeft, Settings2 } from 'lucide-react'
import { creditArea, creditMenuItems } from '@/components/credit-navigation'
import { collectionNavigationLabels } from '@/components/collection-navigation'
import { lineInfo, type CollectionLine } from '@/lib/demo-data'

/** Breadcrumb derived from the current app route. */
export function AppBreadcrumb() {
  const { pathname } = useLocation()
  const creditCollectionPath = /^\/(?:collection\/(?:kredit\/kunjungan|be|fe|sc)|kredit\/(?:kunjungan|be|fe|sc))(?:\/|$)/.test(pathname)
  if (creditCollectionPath || pathname === creditArea.path || pathname.startsWith(`${creditArea.path}/`)) {
    if (creditCollectionPath) {
      const routePath = pathname.startsWith('/kredit/kunjungan')
        ? pathname.replace(/^\/kredit\/kunjungan/, '/collection/kredit/kunjungan')
        : pathname.startsWith('/kredit/')
          ? pathname.replace(/^\/kredit/, '/collection')
          : pathname
      const segments = routePath.split('/').filter(Boolean)
      let label: string = collectionNavigationLabels.creditVisits
      const Icon = creditArea.icon
      if (segments[1] !== 'kredit') {
        const line = segments[1] as CollectionLine
        label = lineInfo[line]?.label || line.toUpperCase()
      } else if (segments.length > 3) {
        label = 'Detail Kunjungan Kredit'
      }
      const AreaIcon = creditArea.icon
      return <nav className="app-breadcrumb" aria-label="Breadcrumb">
        <ol>
          <li><AreaIcon size={15} aria-hidden="true" /><Link to="/kredit/kunjungan">{creditArea.label}</Link></li>
          <li><ChevronRight size={13} aria-hidden="true" /><Icon size={15} aria-hidden="true" /><span aria-current="page">{label}</span></li>
        </ol>
      </nav>
    }
    const currentItem = [...creditMenuItems].reverse().find(({ path }) => pathname === path || (path !== creditArea.path && pathname.startsWith(`${path}/`)))
      || creditMenuItems[0]
    const AreaIcon = creditArea.icon
    const MenuIcon = currentItem.icon
    return <nav className="app-breadcrumb" aria-label="Breadcrumb">
      <ol>
        <li><AreaIcon size={15} aria-hidden="true" /><Link to={creditArea.path}>{creditArea.label}</Link></li>
        <li><ChevronRight size={13} aria-hidden="true" /><MenuIcon size={15} aria-hidden="true" /><span aria-current="page">{currentItem.label}</span></li>
      </ol>
    </nav>
  }

  const segments = pathname.split('/').filter(Boolean)
  if (pathname === '/') return <nav className="app-breadcrumb" aria-label="Breadcrumb">
    <ol>
      <li><PanelsTopLeft size={15} aria-hidden="true" /><Link to="/hapus-buku">Hapus Buku</Link></li>
      <li><ChevronRight size={13} aria-hidden="true" /><LayoutDashboard size={15} aria-hidden="true" /><span aria-current="page">Ringkasan</span></li>
    </ol>
  </nav>
  if (!segments.length) return null

  if (pathname === '/admin/data-hapus-buku') return <nav className="app-breadcrumb" aria-label="Breadcrumb">
    <ol>
      <li><Settings2 size={15} aria-hidden="true" /><span>Administrasi</span></li>
      <li><ChevronRight size={13} aria-hidden="true" /><Database size={15} aria-hidden="true" /><span aria-current="page">Data Hapus Buku</span></li>
    </ol>
  </nav>

  if (pathname === '/admin/integrasi-api') return <nav className="app-breadcrumb" aria-label="Breadcrumb">
    <ol>
      <li><Settings2 size={15} aria-hidden="true" /><span>Administrasi</span></li>
      <li><ChevronRight size={13} aria-hidden="true" /><Database size={15} aria-hidden="true" /><span aria-current="page">Integrasi API</span></li>
    </ol>
  </nav>

  if (pathname === '/setting_rbac') return <nav className="app-breadcrumb" aria-label="Breadcrumb">
    <ol>
      <li><Settings2 size={15} aria-hidden="true" /><span>Administrasi</span></li>
      <li><ChevronRight size={13} aria-hidden="true" /><Settings2 size={15} aria-hidden="true" /><span aria-current="page">Matrix Akses Menu</span></li>
    </ol>
  </nav>

  const isHapusBukuWorkspacePath = pathname === '/hapus-buku' || pathname.startsWith('/hapus-buku/') || pathname.startsWith('/collection/') || pathname === '/account-handle' || pathname.startsWith('/account-handle/')
  if (isHapusBukuWorkspacePath) {
    const parts = pathname.split('/').filter(Boolean)
    const isAccountHandlePath = parts[0] === 'account-handle' || (parts[0] === 'hapus-buku' && parts[1] === 'account-handle')
    const subPath = parts[0] === 'account-handle' ? parts : parts[0] === 'hapus-buku' ? parts.slice(1) : parts.slice(1)
    const cleanParts = subPath[0] === 'hapus-buku' ? subPath.slice(1) : subPath
    const primaryPath = '/hapus-buku/account-handle'
    const crumbs = [{ label: 'Hapus Buku', Icon: PanelsTopLeft, to: '/hapus-buku' }]

    if (isAccountHandlePath) {
      crumbs.push({ label: 'Account Handle', Icon: LayoutDashboard, to: primaryPath })
      if (parts.length > 2) {
        const pageLabel = parts.includes('riwayat') ? 'Riwayat kunjungan' : parts.includes('kunjungan') ? (parts.includes('new') ? 'Catat kunjungan' : 'Detail kunjungan') : 'Detail debitur'
        crumbs.push({ label: pageLabel, Icon: LayoutDashboard, to: pathname })
      }
    } else if (cleanParts[0] === 'janji-bayar') {
      crumbs.push({ label: 'Janji Bayar', Icon: LayoutDashboard, to: pathname })
    } else if (cleanParts[0] === 'kunjungan') {
      crumbs.push({ label: collectionNavigationLabels.phVisits, Icon: LayoutDashboard, to: pathname })
    } else if (cleanParts[0] === 'laporan') {
      crumbs.push({ label: collectionNavigationLabels.phReport, Icon: LayoutDashboard, to: pathname })
    } else if (cleanParts[0] === 'progres-mapping') {
      crumbs.push({ label: cleanParts.length > 1 ? 'Rekening Mapping PH' : collectionNavigationLabels.phMappingProgress, Icon: LayoutDashboard, to: pathname })
    } else if (cleanParts[0] === 'visits') {
      crumbs.push({ label: cleanParts[1] ? (cleanParts[1] === 'new' ? 'Catat kunjungan' : 'Detail kunjungan') : 'Rekap Kunjungan', Icon: LayoutDashboard, to: pathname })
    } else if (cleanParts.length > 0) {
      const pageLabel = cleanParts.includes('riwayat')
        ? 'Riwayat kunjungan'
        : cleanParts.includes('kunjungan')
          ? (cleanParts.includes('new') ? 'Catat kunjungan' : 'Detail kunjungan')
          : 'Detail debitur'
      crumbs.push({ label: pageLabel, Icon: LayoutDashboard, to: pathname })
    }

    return <nav className="app-breadcrumb" aria-label="Breadcrumb">
      <ol>{crumbs.map((crumb, index) => <li key={`${crumb.to}-${index}`}>
        {index > 0 && <ChevronRight size={13} aria-hidden="true" />}
        <crumb.Icon size={15} aria-hidden="true" />
        {index === crumbs.length - 1 ? <span aria-current="page">{crumb.label}</span> : <Link to={crumb.to}>{crumb.label}</Link>}
      </li>)}</ol>
    </nav>
  }

  const crumbs = segments.map((segment, index) => ({
    label: decodeURIComponent(segment),
    Icon: LayoutDashboard,
    to: `/${segments.slice(0, index + 1).join('/')}`,
  }))

  return <nav className="app-breadcrumb" aria-label="Breadcrumb">
    <ol>{crumbs.map((crumb, index) => <li key={crumb.to}>
      {index > 0 && <ChevronRight size={13} aria-hidden="true" />}
      <crumb.Icon size={15} aria-hidden="true" />
      {index === crumbs.length - 1 ? <span aria-current="page">{crumb.label}</span> : <Link to={crumb.to}>{crumb.label}</Link>}
    </li>)}</ol>
  </nav>
}
