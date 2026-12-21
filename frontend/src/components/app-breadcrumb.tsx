import { Link, useLocation } from 'react-router-dom'
import { ChevronRight, LayoutDashboard } from 'lucide-react'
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
  const isPhAccountRoute = segments[0] === 'account-handle' && segments[1] === 'ph'
  const isPhCollectionRoute = segments[0] === 'collection' && segments[1] === 'hapus-buku'
  const isPhHistoryRoute = (isPhAccountRoute || isPhCollectionRoute) && (
    segments.includes('riwayat') || (segments.includes('kunjungan') && segments.length > 4 && segments[segments.length - 1] !== 'new')
  )
  if (isPhHistoryRoute) return null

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
