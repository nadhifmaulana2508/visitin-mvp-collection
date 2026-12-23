export type PhDebtor = {
  id: number
  nomor_rekening: string
  nomor_rekening_lama: string | null
  nama_nasabah: string | null
  kode_kantor: string | null
  nama_kantor: string | null
  alamat: string | null
  desa: string | null
  kecamatan: string | null
  kabupaten_kota: string | null
  plafond: string | null
  saldo_hapus_buku: string | null
  /** Saldo snapshot closing dikurangi total pembayaran sampai tanggal actual. */
  saldo_ph: string | null
  pic_employee_id: string | null
  pic_employee_name: string | null
  pic_employee_job_position: string | null
  rekening_tabungan: string[]
  visit_frequency: number
  payment_status: 'paid' | 'unpaid' | 'unknown'
  last_visit_status: 'contacted' | 'non_contacted' | null
  last_visit_code: string | null
  last_visit_at: string | null
  last_visit_note: string | null
  last_promise_code: string | null
  last_promise_at: string | null
  last_promise_amount?: string | null
  actual_date: string
  /** Total pembayaran pada rentang closing-actual. */
  amount_call?: string | null
  /** Saldo Amount Call sedang dimuat setelah identitas rekening ditampilkan. */
  balance_pending?: boolean
  /** Pembayaran terakhir pada rentang closing-actual. */
  last_payment?: {
    transaction_date: string
    amount: string
  } | null
  created?: string
}

export function isPhBalanceSettled(balance: string | null | undefined): boolean {
  const normalized = balance?.trim()
  return Boolean(normalized) && Number.isFinite(Number(normalized)) && Number(normalized) <= 0
}

export function phVisitBlockedReason(balance: string | null | undefined): string | null {
  const normalized = balance?.trim()
  if (!normalized || !Number.isFinite(Number(normalized))) {
    return 'Saldo akhir PH belum tersedia, jadi kunjungan belum dapat dicatat.'
  }
  if (isPhBalanceSettled(normalized)) {
    return 'Saldo PH sudah lunas. Kunjungan tidak dapat dicatat.'
  }
  return null
}

export type PhScope = { type: 'pusat' | 'korwil' | 'cabang'; label: string }
export type PhKorwilOption = { key: string; label: string; start: string; end: string }
export type PhOfficeOption = { kode_kantor: string; nama_kantor: string; korwil: string | null; korwil_label: string | null }
export type PhMappedEmployee = { employee_id: string; employee_name: string; job_position: string; assigned_count: number }
export type PhOfficeSummary = { kode_kantor: string; nama_kantor: string; nominative_count: number; mapped_account_count: number; visit_count: number }

export type PhListResponse = {
  items: PhDebtor[]
  summary: {
    total_accounts: number
    visited_accounts?: number
    total_saldo_ph: string | null
    total_amount_call?: string | null
    total_promise_amount?: string | null
    total_visit_count?: number
    total_estimated_reward?: string | null
    reward_before_2020?: string | null
    reward_2020_2023?: string | null
    reward_2024_2026?: string | null
  }
  scope: PhScope
  offices: PhOfficeOption[]
  office_items?: PhOfficeSummary[]
  korwils: PhKorwilOption[]
  pic_employees?: PhMappedEmployee[]
  filters: {
    created: string
    actual_date: string
    range_start?: string
    writeoff_year: string
    kode_kantor: string
    promise_action: string
    korwil?: string
    pic_employee_id?: string
    visit_frequency: string
    payment_status: string
    pic_status: 'all' | 'mapped' | 'unmapped'
    team_type: 'all' | 'task_force' | 'dpk'
    visit_status: string
    kabupaten_kota: string
    kecamatan: string
    desa: string
  }
  regions: { kabupaten_kota: string[]; kecamatan: string[]; desa: string[] }
  amount_call: { available: boolean; stale: boolean; message: string | null }
  balance_amount_call?: { available: boolean; stale: boolean; message: string | null }
  pagination: { page: number; per_page: number; total_rows: number; total_pages: number }
}

export type PhRegionOptions = { kabupaten_kota: string[]; kecamatan: string[]; desa: string[] }

export type PhPicEmployee = {
  employee_id: string
  full_name: string
  job_position: string
  assigned_count: number
}

export type PhPicAssignmentResponse = {
  office_code: string
  employee: PhPicEmployee
  assigned_count: number
  mapped_accounts: number
}

type PhDebtorApiEnvelope = { status: number; message?: string; data?: PhDebtor | null }

const phDebtorCache = new Map<string, { savedAt: number; debtor: PhDebtor | null }>()
const phDebtorCacheTtlMs = 20_000

function rememberPhDebtor(cacheKey: string, debtor: PhDebtor | null) {
  if (!phDebtorCache.has(cacheKey) && phDebtorCache.size >= 100) {
    const oldestKey = phDebtorCache.keys().next().value
    if (oldestKey !== undefined) phDebtorCache.delete(oldestKey)
  }
  phDebtorCache.set(cacheKey, { savedAt: Date.now(), debtor })
}

async function loadPhDebtorFromList(
  account: string,
  basePath: string,
  signal: AbortSignal | undefined,
  options: PhDebtorLoadOptions,
): Promise<PhDebtor | null> {
  let page = 1
  let totalPages = 1
  do {
    const params = new URLSearchParams({
      action: options.assignedOnly ? 'collection_ph_my_accounts' : 'collection_ph_list',
      q: account,
      page: String(page),
      per_page: '100',
      lightweight: '1',
    })
    if (options.created) params.set('created', options.created)
    if (options.actualDate) params.set('actual_date', options.actualDate)
    if (options.rangeStart) params.set('range_start', options.rangeStart)

    let response: Response
    try {
      response = await fetch(`${basePath}/index.php?url=api/index&${params.toString()}`, {
        method: 'GET',
        credentials: 'include',
        headers: { Accept: 'application/json' },
        signal,
      })
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') throw error
      throw new PhApiError('Data rekening PH gagal dimuat. Periksa koneksi lalu coba lagi.')
    }

    const payload = await readPhResponse<PhListResponse>(response)
    const exactMatch = payload.items.find((item) => item.nomor_rekening === account)
    if (exactMatch) return exactMatch
    totalPages = payload.pagination.total_pages
    page += 1
  } while (page <= totalPages)

  return null
}

export class PhApiError extends Error {
  readonly status?: number

  constructor(message: string, status?: number) {
    super(message)
    this.name = 'PhApiError'
    this.status = status
  }
}

export type PhDebtorLoadOptions = { created?: string; actualDate?: string; rangeStart?: string; assignedOnly?: boolean; accessScopeKey?: string; fast?: boolean }

export async function loadPhDebtor(
  account: string,
  basePath: string,
  signal?: AbortSignal,
  options: PhDebtorLoadOptions = {},
): Promise<PhDebtor | null> {
  const params = new URLSearchParams({
    action: options.assignedOnly ? 'collection_ph_my_account_detail' : 'collection_ph_detail',
    account,
  })
  if (options.created) params.set('created', options.created)
  if (options.actualDate) params.set('actual_date', options.actualDate)
  if (options.rangeStart) params.set('range_start', options.rangeStart)
  if (options.fast) params.set('fast', '1')
  const cacheKey = JSON.stringify([basePath, account, options.created || '', options.actualDate || '', options.rangeStart || '', Boolean(options.assignedOnly), options.accessScopeKey || ''])
  const cached = phDebtorCache.get(cacheKey)
  if (cached && Date.now() - cached.savedAt < phDebtorCacheTtlMs) return cached.debtor
  if (cached) phDebtorCache.delete(cacheKey)

  let response: Response
  try {
    response = await fetch(`${basePath}/index.php?url=api/index&${params.toString()}`, {
      method: 'GET',
      credentials: 'include',
      headers: { Accept: 'application/json' },
      signal,
    })
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error
    throw new PhApiError('Data rekening PH gagal dimuat. Periksa koneksi lalu coba lagi.')
  }

  let payload: PhDebtorApiEnvelope
  try {
    payload = await response.json() as PhDebtorApiEnvelope
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error
    if (response.status === 404 && !response.headers.get('Content-Type')?.toLowerCase().includes('application/json')) {
      const debtor = await loadPhDebtorFromList(account, basePath, signal, options)
      if (!signal?.aborted) rememberPhDebtor(cacheKey, debtor)
      return debtor
    }
    throw new PhApiError('Respons server tidak dapat dibaca.', response.status)
  }

  if (response.status === 404 && payload.status === 404) {
    if (!signal?.aborted) rememberPhDebtor(cacheKey, null)
    return null
  }
  if (!response.ok || payload.status !== 200) {
    throw new PhApiError(payload.message || 'Data rekening PH gagal dimuat.', response.status)
  }
  if (!payload.data) throw new PhApiError('Detail rekening PH tidak tersedia.', response.status)

  if (!signal?.aborted && !payload.data.balance_pending) {
    rememberPhDebtor(cacheKey, payload.data)
  }
  return payload.data
}

export function clearPhDebtorCache() {
  phDebtorCache.clear()
}

export function formatPhCurrency(value: string | null) {
  if (value === null || value === '') return '—'
  const amount = Number(value)
  return Number.isFinite(amount)
    ? new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(amount)
    : '—'
}

export function formatPhDate(value: string | null) {
  if (!value) return '—'
  const parts = value.split('-').map(Number)
  if (parts.length !== 3 || parts.some((part) => !Number.isFinite(part))) return '—'
  const [year, month, day] = parts
  return new Intl.DateTimeFormat('id-ID', { day: '2-digit', month: 'short', year: 'numeric' })
    .format(new Date(year, month - 1, day))
}

type PhPicApiEnvelope<T> = { status: number; message?: string; data?: T | null }

async function readPhResponse<T>(response: Response): Promise<T> {
  let payload: PhPicApiEnvelope<T>
  try {
    payload = await response.json() as PhPicApiEnvelope<T>
  } catch {
    throw new PhApiError('Respons server PH tidak dapat dibaca.', response.status)
  }
  if (!response.ok || payload.status !== 200 || !payload.data) {
    throw new PhApiError(payload.message || 'Permintaan data PH gagal diproses.', response.status)
  }
  return payload.data
}

export async function loadPhList(
  basePath: string,
  params: URLSearchParams,
  signal?: AbortSignal,
  assignedOnly = false,
): Promise<PhListResponse> {
  params.set('action', assignedOnly ? 'collection_ph_my_accounts' : 'collection_ph_list')
  try {
    const response = await fetch(`${basePath}/index.php?url=api/index&${params.toString()}`, {
      method: 'GET',
      credentials: 'include',
      headers: { Accept: 'application/json' },
      signal,
    })
    return await readPhResponse<PhListResponse>(response)
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error
    if (error instanceof PhApiError) throw error
    throw new PhApiError('Daftar Hapus Buku gagal dimuat. Periksa koneksi lalu coba lagi.')
  }
}

export async function loadPhRegionOptions(
  basePath: string,
  params: URLSearchParams,
  signal?: AbortSignal,
): Promise<PhRegionOptions> {
  params.set('action', 'collection_ph_region_options')
  try {
    const response = await fetch(`${basePath}/index.php?url=api/index&${params.toString()}`, {
      method: 'GET',
      credentials: 'include',
      headers: { Accept: 'application/json' },
      signal,
    })
    return (await readPhResponse<{ regions: PhRegionOptions }>(response)).regions
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error
    if (error instanceof PhApiError) throw error
    throw new PhApiError('Opsi wilayah PH gagal dimuat. Periksa koneksi lalu coba lagi.')
  }
}

export async function loadPhPicEmployees(
  basePath: string,
  officeCode: string,
  closingDate: string,
  signal?: AbortSignal,
): Promise<{ office_code: string; employees: PhPicEmployee[] }> {
  const params = new URLSearchParams({ action: 'collection_ph_pic_employees', kode_kantor: officeCode, created: closingDate })
  try {
    const response = await fetch(`${basePath}/index.php?url=api/index&${params.toString()}`, {
      method: 'GET',
      credentials: 'include',
      headers: { Accept: 'application/json' },
      signal,
    })
    return await readPhResponse<{ office_code: string; employees: PhPicEmployee[] }>(response)
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error
    if (error instanceof PhApiError) throw error
    throw new PhApiError('Daftar pegawai kantor gagal dimuat.')
  }
}

export async function assignPhPics(
  basePath: string,
  input: { kode_kantor: string; created: string; accounts: string[]; employee_id: string },
): Promise<PhPicAssignmentResponse> {
  const params = new URLSearchParams({ action: 'collection_ph_pic_assign' })
  try {
    const response = await fetch(`${basePath}/index.php?url=api/index&${params.toString()}`, {
      method: 'POST',
      credentials: 'include',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    })
    return await readPhResponse<PhPicAssignmentResponse>(response)
  } catch (error) {
    if (error instanceof PhApiError) throw error
    throw new PhApiError('Mapping PIC gagal disimpan. Periksa koneksi lalu coba lagi.')
  }
}

export type PhPicMappingInput = { no_rekening: string; id_peg: string; kode_kantor?: string; source_row?: number }

export type PhPicImportSkippedEmployee = { row_number: number; id_peg: string; office_code: string }

export async function importPhPicMappings(
  basePath: string,
  input: { created: string; kode_kantor?: string; mappings: PhPicMappingInput[] },
): Promise<{ mapped_count: number; employee_count: number; skipped_count: number; skipped_invalid_employees: PhPicImportSkippedEmployee[] }> {
  const params = new URLSearchParams({ action: 'collection_ph_pic_import' })
  try {
    const response = await fetch(`${basePath}/index.php?url=api/index&${params.toString()}`, {
      method: 'POST',
      credentials: 'include',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    })
    return await readPhResponse<{ mapped_count: number; employee_count: number; skipped_count: number; skipped_invalid_employees: PhPicImportSkippedEmployee[] }>(response)
  } catch (error) {
    if (error instanceof PhApiError) throw error
    throw new PhApiError('Mapping dari file gagal disimpan. Periksa koneksi lalu coba lagi.')
  }
}
