import type { PhListResponse, PhKorwilOption, PhOfficeOption, PhScope } from '@/lib/collection-ph-api'
import { PhApiError } from '@/lib/collection-ph-api'

export type PhMappingProgressItem = {
  employee_id: string
  employee_name: string
  employee_job_position: string
  assigned_accounts: number
  office_count: number
  office_names: string
  visited_accounts: number
  visit_count: number
  total_amount_call: string | null
  total_promise_amount: string
  total_saldo_ph: string | null
  team_type?: 'all' | 'task_force' | 'dpk' | 'unmapped'
  mapping_status?: 'mapped' | 'unmapped'
}

export type PhMappingOfficeItem = {
  kode_kantor: string
  nama_kantor: string
  employee_count: number
  mapped_account_count: number
  nominative_count: number
  total_saldo_ph: string | null
  total_amount_call: string | null
  total_promise_amount: string
  visit_count: number
}

export type PhMappingProgressResponse = {
  items: PhMappingProgressItem[]
  office_items: PhMappingOfficeItem[]
  unmapped_office_count: number
  summary: {
    employee_count: number
    total_assigned_accounts: number
    total_amount_call: string | null
    total_promise_amount: string
    total_nominative_promise_amount?: string
    total_saldo_ph: string | null
    total_closing_saldo_ph: string
    visited_accounts: number
    visit_count: number
    dpk_account_count?: number
  }
  employees: Array<{ id: string; name: string; job_position: string }>
  offices: PhOfficeOption[]
  korwils: PhKorwilOption[]
  scope: PhScope
  filters: { kode_kantor: string; korwil: string; employee_id: string; team_type?: 'all' | 'dpk' | 'task_force'; mapping_status?: 'all' | 'mapped' | 'unmapped'; created: string; actual_date: string }
  amount_call: { available: boolean; stale: boolean; message: string | null }
  pagination: { page: number; per_page: number; total_rows: number; total_pages: number }
}

export type PhDpkImportResult = { imported_count: number; source_file_name: string }

type ApiEnvelope<T> = { status: number; message?: string; data?: T | null }

async function load<T>(basePath: string, params: URLSearchParams, signal?: AbortSignal): Promise<T> {
  try {
    const response = await fetch(`${basePath}/index.php?url=api/index&${params.toString()}`, {
      method: 'GET',
      credentials: 'include',
      headers: { Accept: 'application/json' },
      signal,
    })
    let payload: ApiEnvelope<T>
    try {
      payload = await response.json() as ApiEnvelope<T>
    } catch {
      throw new PhApiError('Respons server progres mapping tidak dapat dibaca.', response.status)
    }
    if (!response.ok || payload.status !== 200 || !payload.data) {
      throw new PhApiError(payload.message || 'Data progres mapping gagal dimuat.', response.status)
    }
    return payload.data
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error
    if (error instanceof PhApiError) throw error
    throw new PhApiError('Data progres mapping gagal dimuat. Periksa koneksi lalu coba lagi.')
  }
}

export async function deletePhPicMappings(
  basePath: string,
  input: { employee_id: string; created: string; kode_kantor?: string; korwil?: string },
): Promise<{ employee_id: string; deleted_count: number }> {
  let response: Response
  try {
    response = await fetch(`${basePath}/index.php?url=api/index&action=collection_ph_pic_delete`, {
      method: 'POST',
      credentials: 'include',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    })
  } catch {
    throw new PhApiError('Tidak dapat terhubung ke server. Coba lagi.')
  }

  let payload: ApiEnvelope<{ employee_id: string; deleted_count: number }>
  try {
    payload = await response.json() as ApiEnvelope<{ employee_id: string; deleted_count: number }>
  } catch {
    throw new PhApiError('Respons server penghapusan mapping tidak dapat dibaca.', response.status)
  }
  if (!response.ok || payload.status !== 200 || !payload.data) {
    throw new PhApiError(payload.message || 'Mapping PH gagal dihapus.', response.status)
  }
  return payload.data
}

export function loadPhMappingProgress(basePath: string, params: URLSearchParams, signal?: AbortSignal) {
  params.set('action', 'collection_ph_mapping_progress')
  return load<PhMappingProgressResponse>(basePath, params, signal)
}

export async function importPhDpkAccounts(
  basePath: string,
  input: { accounts: string[]; source_file_name: string },
): Promise<PhDpkImportResult> {
  let response: Response
  try {
    response = await fetch(`${basePath}/index.php?url=api/index&action=collection_ph_dpk_import`, {
      method: 'POST',
      credentials: 'include',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    })
  } catch {
    throw new PhApiError('Tidak dapat terhubung ke server. Coba lagi.')
  }
  let payload: ApiEnvelope<PhDpkImportResult>
  try {
    payload = await response.json() as ApiEnvelope<PhDpkImportResult>
  } catch {
    throw new PhApiError('Respons server impor DPK tidak dapat dibaca.', response.status)
  }
  if (!response.ok || payload.status !== 200 || !payload.data) {
    throw new PhApiError(payload.message || 'Daftar DPK gagal diimpor.', response.status)
  }
  return payload.data
}

export function loadPhMappingAccounts(basePath: string, params: URLSearchParams, signal?: AbortSignal) {
  params.set('action', 'collection_ph_mapping_accounts')
  return load<PhListResponse>(basePath, params, signal)
}
