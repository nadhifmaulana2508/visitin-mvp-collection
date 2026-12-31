import {
  BriefcaseBusiness,
  CalendarDays,
  PackageOpen,
  Landmark,
  LayoutDashboard,
  TrendingUp,
  UsersRound,
  type LucideIcon,
} from 'lucide-react'

export const creditArea = {
  label: 'Kredit',
  icon: Landmark,
  path: '/credit',
}

export type CreditMenuItem = {
  label: string
  icon: LucideIcon
  path: string
  isVisible: (access: {
    canViewReferrals?: boolean
    canInput?: boolean
    canViewPipeline?: boolean
    canViewAgenda?: boolean
    canAssign?: boolean
    canManageProducts?: boolean
  canViewRecommendations?: boolean
  }) => boolean
}

export const creditMenuItems: CreditMenuItem[] = [
  { label: 'Ringkasan', icon: LayoutDashboard, path: '/credit', isVisible: () => true },
  { label: 'Referal prospek', icon: BriefcaseBusiness, path: '/credit/referrals', isVisible: (access) => Boolean(access.canViewReferrals) },
  { label: 'Pipeline Kredit', icon: Landmark, path: '/credit/pipeline', isVisible: (access) => Boolean(access.canViewPipeline) },
  { label: 'Rekomendasi Pipeline', icon: TrendingUp, path: '/credit/pipeline-recommendations', isVisible: (access) => Boolean(access.canViewRecommendations ?? access.canViewPipeline) },
  { label: 'Agenda AO', icon: CalendarDays, path: '/credit/agenda', isVisible: (access) => Boolean(access.canViewAgenda) },
  { label: 'Penugasan AO', icon: UsersRound, path: '/credit/assignment', isVisible: (access) => Boolean(access.canAssign) },
  { label: 'Master Produk', icon: PackageOpen, path: '/credit/products', isVisible: (access) => Boolean(access.canManageProducts) },
]
