export type RbacMenu = {
  feature_key: string
  feature_label: string
  module_name: string
  sort_order: number
}

export type RbacUser = {
  employee_id: string
  full_name: string
  job_position: string
  group_jabatan: string
  unit_kerja: string
  branch_name: string
}

export type RbacBootstrap = {
  menus: RbacMenu[]
  jobs: string[]
  divisions: string[]
  users: RbacUser[]
  permission_counts?: Record<string, number>
}

export type RbacPermission = {
  feature_key: string
  can_view: boolean | number
  can_delete?: boolean | number
  can_export?: boolean | number
}

export type RbacMatrix = {
  permissions: RbacPermission[]
  source: string
  global_denied_feature_keys?: string[]
  global_allowed_feature_keys?: string[]
  global_mapping_actions?: { can_delete: boolean | null; can_export: boolean | null }
}

type ApiEnvelope<T> = {
  status?: number
  message?: string
  data?: T | null
}

export class RbacApiError extends Error {
  readonly status?: number

  constructor(message: string, status?: number) {
    super(message)
    this.name = 'RbacApiError'
    this.status = status
  }
}

async function request<T>(basePath: string, action: string, options: RequestInit = {}): Promise<T> {
  let response: Response
  const headers = new Headers(options.headers)
  if (!headers.has('Accept')) headers.set('Accept', 'application/json')
  try {
    response = await fetch(`${basePath.replace(/\/$/, '')}/index.php?url=api/index&action=${action}`, {
      ...options,
      credentials: 'include',
      headers,
    })
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error
    throw new RbacApiError('Tidak dapat terhubung ke server. Coba lagi.')
  }

  let envelope: ApiEnvelope<T>
  try {
    envelope = await response.json() as ApiEnvelope<T>
  } catch {
    const statusText = response.statusText ? ` ${response.statusText}` : ''
    throw new RbacApiError(
      `Server tidak mengirim JSON (HTTP ${response.status}${statusText}). Periksa route API dan log PHP server.`,
      response.status,
    )
  }

  if (!response.ok || (envelope.status !== undefined && envelope.status !== 200)) {
    throw new RbacApiError(envelope.message || `Permintaan gagal (${response.status}).`, response.status)
  }

  return envelope.data as T
}

function queryAction(action: string, params: Record<string, string>) {
  return `${action}&${new URLSearchParams(params).toString()}`
}

export function loadRbacBootstrap(basePath: string, signal?: AbortSignal) {
  return request<RbacBootstrap>(basePath, 'rbac_bootstrap', { method: 'GET', signal })
}

export function loadRbacMatrix(basePath: string, params: Record<string, string>, signal?: AbortSignal) {
  return request<RbacMatrix>(basePath, queryAction('rbac_matrix', params), { method: 'GET', signal })
}

export type SaveRbacPayload =
  | { scope: 'role'; job_position: string; feature_keys: string[]; action_permissions: Record<string, { can_delete: boolean; can_export: boolean }> }
  | { scope: 'division'; unit_kerja: string; feature_keys: string[]; action_permissions: Record<string, { can_delete: boolean; can_export: boolean }> }
  | { scope: 'user'; employee_ids: string[]; feature_keys: string[]; action_permissions: Record<string, { can_delete: boolean; can_export: boolean }> }
  | { scope: 'global'; global_action_permissions: Record<string, { can_delete?: boolean | null; can_export?: boolean | null }> }

export function saveRbacMatrix(basePath: string, payload: SaveRbacPayload) {
  return request<null>(basePath, 'rbac_save', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
}

export function resetRbacUsers(basePath: string, employeeIds: string[]) {
  return request<null>(basePath, 'rbac_reset_users', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ employee_ids: employeeIds }),
  })
}

export function bulkDenyRbacPermission(basePath: string, featureKey: string) {
  return request<{ feature_key: string }>(basePath, 'rbac_bulk_deny_permission', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ feature_key: featureKey }),
  })
}

export function bulkGrantRbacPermission(basePath: string, featureKey: string) {
  return request<{ feature_key: string }>(basePath, 'rbac_bulk_grant_permission', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ feature_key: featureKey }),
  })
}
