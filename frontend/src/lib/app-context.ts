export type VisitinAppContext = {
  basePath: string
  authenticated?: boolean
  canManageRbac?: boolean
  canManagePhMapping?: boolean
  phMappingActions?: {
    canDelete?: boolean
    canExport?: boolean
  }
  canViewAuditLog?: boolean
  auditLogOnly?: boolean
  creditAccess?: {
    canViewReferrals?: boolean
    canInput?: boolean
    canViewPipeline?: boolean
    canAssign?: boolean
    canInitialFollowUp?: boolean
    canDecideRac?: boolean
    canPipelineFollowUp?: boolean
    canFinalizePipeline?: boolean
    isCreditAo?: boolean
  }
  menuAccess?: {
    collectionWorkspace?: boolean
    creditWorkspace?: boolean
    dashboard?: boolean
    phVisits?: boolean
    collectionSummaryDetail?: boolean
    phReport?: boolean
    phMappingProgress?: boolean
    collection?: Partial<Record<'hapus-buku' | 'be' | 'fe' | 'sc', boolean>>
  }
  accountHandle?: {
    ph?: boolean
    mappedPh?: boolean
  }
  loginError?: string
  user?: {
    name?: string
    employeeId?: string
    officeCode?: string
    email?: string
    phone?: string
    branchName?: string
    unitCode?: string
    jobPosition?: string
    unit?: string
    level?: string
    group?: string
    role?: string
    permissions?: string[]
  }
}

declare global {
  interface Window {
    VISITIN_CONTEXT?: VisitinAppContext
  }
}

export const appContext = typeof window === 'undefined' ? undefined : window.VISITIN_CONTEXT

const phClosingDataAdminEmployeeIds = new Set(['102-119'])

export function canManagePhClosingData() {
  return phClosingDataAdminEmployeeIds.has(String(appContext?.user?.employeeId || '').trim())
}

export const demoIdentity = {
  name: appContext?.user?.name || 'AO Remedial Contoh',
  jobPosition: appContext?.user?.jobPosition || 'Account Officer Remedial',
  unit: appContext?.user?.unit || 'Unit Kerja Contoh',
  group: appContext?.user?.group || '',
  isPreview: !appContext?.user?.name,
}
