import type { PhKorwilOption, PhOfficeOption, PhScope } from '@/lib/collection-ph-api'

export type PhVisit = {
  id: string
  phAccountId: number
  account: string
  debtorName: string
  branchCode: string
  branchName: string | null
  isMapped?: boolean | null
  address: string | null
  village: string | null
  district: string | null
  regency: string | null
  amountCall: string | null
  lastPaymentDate: string | null
  phBalance: string | null
  employeeId: string
  author: string
  actionCode: string
  actionStatus: 'contacted' | 'non_contacted' | null
  actionType: string
  location: string
  personMet: string
  personName: string | null
  personPhone: string | null
  note: string
  promiseAmount: string | null
  promiseDate: string | null
  latitude: number | null
  longitude: number | null
  hasPhoto: boolean
  createdAt: string
}

export type PhVisitListResponse = {
  items: PhVisit[]
  summary: {
    visit_count: number
    debtor_count: number
    employee_count: number
    total_promise_amount: string
    total_amount_call: string | null
    total_saldo_ph: string | null
    mapped_visit_count: number
    unmapped_visit_count: number
  }
  visit_detail_by_office?: Array<{
    kode_kantor: string
    nama_kantor: string
    kode_tindakan: string
    nama_tindakan: string
    status_kunjungan: 'contacted' | 'non_contacted' | null
    jumlah: number
  }>
  employees: Array<{ id: string; name: string }>
  offices: PhOfficeOption[]
  korwils: PhKorwilOption[]
  regions: { kabupaten_kota: string[]; kecamatan: string[]; desa: string[] }
  filters: {
    kode_kantor: string
    korwil: string
    created: string
    actual_date: string
    range_start?: string
    visit_from?: string
    visit_to?: string
    pic_employee_id?: string
    writeoff_year: string
    payment_status: string
    visit_status: string
    promise_action: string
    promise_date_scope: 'current_month' | 'all'
    pic_status: string
    visit_frequency: string
    kabupaten_kota: string
    kecamatan: string
    desa: string
    employee_id: string
    visit_date?: string
    visit_action_code?: string
    visit_location?: string
  }
  amount_call: { available: boolean; stale: boolean; message: string | null }
  scope: PhScope
  pagination: { page: number; per_page: number; total_rows: number; total_pages: number }
  snapshot_available?: boolean | null
}

export type PhVisitSummaryResponse = Pick<PhVisitListResponse, 'summary' | 'amount_call' | 'snapshot_available'>

export type PhVisitHistoryResponse = {
  items: PhVisit[]
  pagination: { page: number; per_page: number; total_rows: number; total_pages: number }
}

export type PhVisitAction = {
  kode_tindakan: string
  nama_tindakan: string
  status_kunjungan: 'contacted' | 'non_contacted'
  urutan: number
}

export type PhVisitPersonOption = { value: string; label: string; hint: string | null }
type PhVisitCatalogResponse = {
  items: PhVisitAction[]
  people_met: PhVisitPersonOption[]
  saved_people?: Array<{ relation: string; name: string; phone: string | null }>
  person_catalog_source?: 'database' | 'fallback'
  person_catalog_diagnostic?: { database: string; total_count: number; active_count: number; eligible_count: number } | null
}

type ApiEnvelope<T> = { status: number; message?: string; data?: T | null }

export class PhVisitApiError extends Error {
  readonly status?: number

  constructor(message: string, status?: number) {
    super(message)
    this.name = 'PhVisitApiError'
    this.status = status
  }
}

export async function loadPhVisitActionCatalog(basePath: string, signal?: AbortSignal, assignedOnly = false, phAccountId?: number): Promise<PhVisitCatalogResponse> {
  const params = new URLSearchParams({ action: assignedOnly ? 'collection_ph_my_visit_action_catalog' : 'collection_visit_action_catalog' })
  if (phAccountId) params.set('ph_account_id', String(phAccountId))
  try {
    const response = await fetch(`${basePath}/index.php?url=api/index&${params.toString()}`, {
      method: 'GET',
      credentials: 'include',
      headers: { Accept: 'application/json' },
      signal,
    })
    return await readResponse<PhVisitCatalogResponse>(response)
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error
    if (error instanceof PhVisitApiError) throw error
    throw new PhVisitApiError('Katalog tindakan kunjungan gagal dimuat. Periksa koneksi lalu coba lagi.')
  }
}

async function readResponse<T>(response: Response): Promise<T> {
  let payload: ApiEnvelope<T>
  try {
    payload = await response.json() as ApiEnvelope<T>
  } catch {
    throw new PhVisitApiError('Respons server tidak dapat dibaca.', response.status)
  }
  if (!response.ok || payload.status < 200 || payload.status >= 300 || !payload.data) {
    throw new PhVisitApiError(payload.message || 'Permintaan kunjungan PH gagal.', response.status)
  }
  return payload.data
}

export async function loadPhVisits(
  basePath: string,
  params: URLSearchParams,
  signal?: AbortSignal,
): Promise<PhVisitListResponse> {
  params.set('action', 'collection_ph_visit_list')
  try {
    const response = await fetch(`${basePath}/index.php?url=api/index&${params.toString()}`, {
      method: 'GET',
      credentials: 'include',
      headers: { Accept: 'application/json' },
      signal,
    })
    return await readResponse<PhVisitListResponse>(response)
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error
    if (error instanceof PhVisitApiError) throw error
    throw new PhVisitApiError('Rekap kunjungan PH gagal dimuat. Periksa koneksi lalu coba lagi.')
  }
}

export async function loadPhVisitSummary(
  basePath: string,
  params: URLSearchParams,
  signal?: AbortSignal,
): Promise<PhVisitSummaryResponse> {
  params.set('action', 'collection_ph_visit_list')
  params.set('summary_only', '1')
  params.set('per_page', '25')
  params.set('page', '1')
  try {
    const response = await fetch(`${basePath}/index.php?url=api/index&${params.toString()}`, {
      method: 'GET',
      credentials: 'include',
      headers: { Accept: 'application/json' },
      signal,
    })
    return await readResponse<PhVisitSummaryResponse>(response)
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error
    if (error instanceof PhVisitApiError) throw error
    throw new PhVisitApiError('Pembanding rekap kunjungan PH gagal dimuat. Periksa koneksi lalu coba lagi.')
  }
}

export async function exportPhVisitRecapExcel(
  basePath: string,
  params: URLSearchParams,
  signal?: AbortSignal,
): Promise<Blob> {
  params.set('action', 'collection_ph_visit_list')
  params.set('export_xlsx', '1')
  try {
    const response = await fetch(`${basePath}/index.php?url=api/index&${params.toString()}`, {
      method: 'GET',
      credentials: 'include',
      headers: { Accept: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' },
      signal,
    })
    if (!response.ok) {
      let message = 'Ekspor rekap kunjungan PH gagal dibuat.'
      try {
        const payload = await response.json() as ApiEnvelope<unknown>
        message = payload.message || message
      } catch { /* Respons error bukan JSON. */ }
      throw new PhVisitApiError(message, response.status)
    }
    return await response.blob()
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error
    if (error instanceof PhVisitApiError) throw error
    throw new PhVisitApiError('Ekspor rekap kunjungan PH gagal dibuat. Periksa koneksi lalu coba lagi.')
  }
}

export async function loadPhVisitHistory(
  basePath: string,
  account: string,
  page = 1,
  perPage = 25,
  signal?: AbortSignal,
  assignedOnly = false,
): Promise<PhVisitHistoryResponse> {
  const params = new URLSearchParams({ action: assignedOnly ? 'collection_ph_my_visit_history' : 'collection_ph_visit_history', account, page: String(page), per_page: String(perPage) })
  try {
    const response = await fetch(`${basePath}/index.php?url=api/index&${params.toString()}`, {
      method: 'GET',
      credentials: 'include',
      headers: { Accept: 'application/json' },
      signal,
    })
    return await readResponse<PhVisitHistoryResponse>(response)
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error
    if (error instanceof PhVisitApiError) throw error
    throw new PhVisitApiError('Riwayat kunjungan PH gagal dimuat. Periksa koneksi lalu coba lagi.')
  }
}

export async function loadPhVisit(
  basePath: string,
  id: string,
  signal?: AbortSignal,
  assignedOnly = false,
): Promise<PhVisit> {
  const params = new URLSearchParams({ action: assignedOnly ? 'collection_ph_my_visit_detail' : 'collection_ph_visit_detail', id })
  try {
    const response = await fetch(`${basePath}/index.php?url=api/index&${params.toString()}`, {
      method: 'GET',
      credentials: 'include',
      headers: { Accept: 'application/json' },
      signal,
    })
    return await readResponse<PhVisit>(response)
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error
    if (error instanceof PhVisitApiError) throw error
    throw new PhVisitApiError('Detail kunjungan PH gagal dimuat. Periksa koneksi lalu coba lagi.')
  }
}

export type CreatePhVisitInput = {
  ph_account_id: number
  nomor_rekening: string
  kode_tindakan: string
  jenis_tindakan: string
  lokasi_tindakan: string
  orang_ditemui: string
  nama_orang_ditemui?: string
  telepon_orang_ditemui?: string
  keterangan: string
  closing_date?: string
  actual_date?: string
  nominal_janji?: string
  tanggal_janji?: string
  latitude?: number
  longitude?: number
  foto_base64?: string
  foto_mime_type?: string
}

export async function createPhVisit(
  basePath: string,
  input: CreatePhVisitInput,
  assignedOnly = false,
): Promise<PhVisit> {
  const params = new URLSearchParams({ action: assignedOnly ? 'collection_ph_my_visit_create' : 'collection_ph_visit_create' })
  try {
    const response = await fetch(`${basePath}/index.php?url=api/index&${params.toString()}`, {
      method: 'POST',
      credentials: 'include',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    })
    return await readResponse<PhVisit>(response)
  } catch (error) {
    if (error instanceof PhVisitApiError) throw error
    throw new PhVisitApiError('Kunjungan PH gagal disimpan. Periksa koneksi lalu coba lagi.')
  }
}

export function phVisitPhotoUrl(basePath: string, id: string, assignedOnly = false): string {
  const params = new URLSearchParams({ action: assignedOnly ? 'collection_ph_my_visit_photo' : 'collection_ph_visit_photo', id })
  return `${basePath}/index.php?url=api/index&${params.toString()}`
}
