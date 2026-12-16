import type { PhKorwilOption, PhOfficeOption } from '@/lib/collection-ph-api'

export type CreditVisit = {
  id: string
  account: string
  segment: 'BE' | 'FE' | 'SC' | null
  debtor_name: string | null
  address: string | null
  closing_date: string | null
  actual_date: string | null
  baki_debet_actual: string | null
  amount_collect: string | null
  latest_promise_amount: string | null
  latest_promise_date: string | null
  branch_code: string
  branch_name: string | null
  ao_code: string | null
  ao_employee_id: string | null
  action_type: string | null
  action_code: string | null
  location: string | null
  person_met: string | null
  promise_amount: string | null
  promise_date: string | null
  note: string | null
  latitude: number | null
  longitude: number | null
  geo_address: string | null
  has_photo: boolean
  photo_path: string | null
  author_id: string | null
  author_name: string | null
  created_at: string | null
}

export type CreditVisitListResponse = {
  items: CreditVisit[]
  summary: { visit_count: number; debtor_count: number; employee_count: number }
  scope: { type: string; label: string; office_codes: string[] }
  offices: PhOfficeOption[]
  korwils: PhKorwilOption[]
  allowed_segments: Array<'BE' | 'FE' | 'SC'>
  filters: {
    kode_kantor: string
    korwil: string
    jenis_tindakan: string
    kode_tindakan: string
    segment: string
    closing_date: string
    actual_date: string
  }
  pagination: { page: number; per_page: number; total_rows: number; total_pages: number }
}

export type CreditVisitHistoryResponse = {
  items: CreditVisit[]
  pagination: { page: number; per_page: number; total_rows: number; total_pages: number }
}

export type CreditVisitAction = {
  kode_tindakan: string
  nama_tindakan: string
  status_kunjungan: 'contacted' | 'non_contacted'
  urutan: number
}

export type CreditVisitPersonOption = { value: string; label: string; hint: string | null }

export type CreateCreditVisitInput = {
  segment: 'BE' | 'FE' | 'SC'
  kode_kantor: string
  no_rekening: string
  closing_date: string
  actual_date: string
  jenis_tindakan: 'KUNJUNGAN' | 'TELEPON' | 'LAINNYA'
  kode_tindakan: string
  lokasi_tindakan: string
  orang_ditemui: string
  keterangan: string
  nominal_janji?: string
  tanggal_janji?: string
  latitude?: number
  longitude?: number
  foto_base64?: string
  foto_mime_type?: string
}

type ApiEnvelope<T> = { status: number; message?: string; data?: T | null }

export class CreditVisitApiError extends Error {
  readonly status?: number

  constructor(message: string, status?: number) {
    super(message)
    this.name = 'CreditVisitApiError'
    this.status = status
  }
}

async function request<T>(basePath: string, params: URLSearchParams, signal?: AbortSignal, init?: RequestInit): Promise<T> {
  let response: Response
  try {
    const headers = new Headers(init?.headers)
    headers.set('Accept', 'application/json')
    response = await fetch(`${basePath}/index.php?url=api/index&${params.toString()}`, {
      ...init,
      method: init?.method || 'GET',
      credentials: 'include',
      headers,
      signal,
    })
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error
    throw new CreditVisitApiError('Rekap kunjungan kredit gagal dimuat. Periksa koneksi lalu coba lagi.')
  }
  let payload: ApiEnvelope<T>
  try {
    payload = await response.json() as ApiEnvelope<T>
  } catch {
    throw new CreditVisitApiError('Respons server tidak dapat dibaca.', response.status)
  }
  if (!response.ok || payload.status < 200 || payload.status >= 300 || !payload.data) {
    throw new CreditVisitApiError(payload.message || 'Permintaan kunjungan kredit gagal.', response.status)
  }
  return payload.data
}

export function loadCreditVisits(basePath: string, params: URLSearchParams, signal?: AbortSignal) {
  params.set('action', 'collection_credit_visit_list')
  return request<CreditVisitListResponse>(basePath, params, signal)
}

export function loadCreditVisit(basePath: string, id: string, signal?: AbortSignal) {
  return request<CreditVisit>(basePath, new URLSearchParams({ action: 'collection_credit_visit_detail', id }), signal)
}

export function loadCreditVisitHistory(
  basePath: string,
  input: { segment: 'BE' | 'FE' | 'SC'; kode_kantor: string; no_rekening: string; closing_date: string; actual_date: string; page?: number; per_page?: number },
  signal?: AbortSignal,
) {
  const params = new URLSearchParams({
    action: 'collection_credit_visit_history',
    segment: input.segment,
    kode_kantor: input.kode_kantor,
    no_rekening: input.no_rekening,
    closing_date: input.closing_date,
    actual_date: input.actual_date,
    page: String(input.page || 1),
    per_page: String(input.per_page || 25),
  })
  return request<CreditVisitHistoryResponse>(basePath, params, signal)
}

export function loadCreditVisitActionCatalog(basePath: string, segment: 'BE' | 'FE' | 'SC', signal?: AbortSignal) {
  const params = new URLSearchParams({ action: 'collection_credit_visit_action_catalog', segment })
  return request<{ items: CreditVisitAction[]; people_met: CreditVisitPersonOption[] }>(basePath, params, signal)
}

export function createCreditVisit(basePath: string, input: CreateCreditVisitInput) {
  const params = new URLSearchParams({ action: 'collection_credit_visit_create' })
  return request<CreditVisit>(basePath, params, undefined, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  })
}
