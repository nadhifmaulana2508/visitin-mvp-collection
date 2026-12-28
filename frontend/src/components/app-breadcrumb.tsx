import { Link, useLocation } from 'react-router-dom'
import { ChevronRight, Database, LayoutDashboard, Settings2 } from 'lucide-react'
import { creditArea, creditMenuItems } from '@/components/credit-navigation'

/** Breadcrumb derived from the current app route. */
export function AppBreadcrumb() {
  const { pathname } = useLocation()
  if (pathname === creditArea.path || pathname.startsWith(`${creditArea.path}/`)) {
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
  if (!segments.length) return null

  if (pathname === '/admin/data-hapus-buku') return <nav className="app-breadcrumb" aria-label="Breadcrumb">
    <ol>
      <li><Settings2 size={15} aria-hidden="true" /><span>Administrasi</span></li>
      <li><ChevronRight size={13} aria-hidden="true" /><Database size={15} aria-hidden="true" /><span aria-current="page">Data Hapus Buku</span></li>
    </ol>
  </nav>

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
