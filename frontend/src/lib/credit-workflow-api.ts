export type CreditWorkflowOffice = { kode_kantor: string; nama_kantor: string; korwil?: string | null }
export type CreditWorkflowAo = { employee_id: string; full_name: string; job_position: string; kode_kantor: string }
export type CreditRealizationMatch = {
  kode_kantor: string
  no_rekening: string
  kode_trans: '110' | '080' | string
  tanggal_realisasi: string | null
  tgl_trans: string
  realisasi_pokok: string | null
  kode_produk: string | null
  nama_produk: string | null
  nama_ao: string | null
  id_peg: string | null
  matched_at: string
}
export type CreditRealizationMode = 'NONAKTIF' | 'UJI_COBA' | 'AKTIF'
export type CreditRealizationModeSettings = {
  mode: CreditRealizationMode
  updated_by: string | null
  updated_at: string | null
  api_configured: boolean
  forced_off: boolean
  history: Array<{ mode: CreditRealizationMode; changed_by: string; changed_at: string }>
}
export type CreditPipelineRecommendationMetric = {
  noa_target: number
  plafon_closing: string
  noa_sudah: number
  nominal_sudah: string
  persentase_sudah: string
  noa_lunas: number
  nominal_lunas: string
  noa_belum_lunas: number
  sisa_belum_lunas: string
  plafon_belum_lunas: string
  noa_topup: number
  os_topup: string
  noa_retensi: number
  os_retensi: string
  noa_drop: number
  os_drop: string
}
export type CreditPipelineRecommendationItem = CreditPipelineRecommendationMetric & {
  kode_cabang: string | null
  nama_kantor: string | null
  group_code: string | null
  group_label: string | null
}
export type CreditPipelineRecommendationResponse = {
  period: { tahun_jt: number; closing_date: string; actual_date: string; target_start_date: string; target_end_date_exclusive: string }
  filters: { breakdown_by: 'CABANG' | 'KANKAS' | 'AO'; kolektibilitas: string[]; kode_kantor: string | null }
  scope: { type: string; office_codes: string[]; region_name: string | null }
  summary: CreditPipelineRecommendationMetric
  items: CreditPipelineRecommendationItem[]
  total: number
}
export type CreditReferral = {
  id: number
  customer_name: string
  phone_number: string
  business_summary: string | null
  location_note: string | null
  referral_reason: string | null
  estimated_loan_amount: string | null
  kode_kantor: string
  nama_kantor: string | null
  referrer_branch_name: string | null
  referrer_id: string
  referrer_name: string
  assigned_to: string | null
  assigned_name: string | null
  assigned_by_name: string | null
  assigned_at: string | null
  rac_result: 'LOLOS' | 'TIDAK_LOLOS' | null
  rac_note: string | null
  rac_at: string | null
  survey_completed_at: string | null
  survey_completed_by: string | null
  pipeline_analysis?: CreditPipelineDecision | null
  pipeline_committee?: CreditPipelineDecision | null
  final_outcome: 'KREDIT_TERJADI' | 'TIDAK_MENJADI_KREDIT' | null
  final_note: string | null
  finalized_at: string | null
  realization_account_no?: string | null
  realization_checked_at?: string | null
  realization_match?: CreditRealizationMatch | null
  realization_mode?: CreditRealizationMode
  workflow_status: 'MENUNGGU_PENUGASAN' | 'FOLLOW_UP_AWAL' | 'PENGUMPULAN_BERKAS' | 'BERKAS_DIREVIEW' | 'SIAP_RAC' | 'RAC_TIDAK_LOLOS' | 'PIPELINE' | 'KREDIT_TERJADI' | 'TIDAK_MENJADI_KREDIT'
  created_at: string
  updated_at: string | null
  agenda_date?: string | null
  agenda_step?: string | null
  agenda_method?: 'TELEPON' | 'WHATSAPP' | 'KUNJUNGAN' | 'LAINNYA' | null
  follow_ups?: CreditReferralFollowUp[]
  collection_items?: CreditCollectionItem[]
  collection_package?: CreditCollectionPackage | null
  collection_item_count?: number
  collection_submitted_at?: string | null
  collection_approved_at?: string | null
}
export type CreditCollectionItem = {
  id: number
  requirement_name: string
  requirement_type: 'BERKAS' | 'DATA'
  guidance: string | null
  is_required: number | boolean
  item_status: 'BELUM_DIMINTA' | 'DIMINTA' | 'DITERIMA' | 'VALID' | 'PERLU_PERBAIKAN' | 'TIDAK_BERLAKU'
  value_text: string | null
  file_path: string | null
  file_name: string | null
  ao_note: string | null
  review_note: string | null
  reviewed_at?: string | null
  reviewed_by_name?: string | null
}
export type CreditCollectionPackage = { product_name: string; requested_amount: string | null; submitted_at: string | null; submitted_by_name?: string | null; returned_at: string | null; return_note: string | null; approved_at: string | null; approved_by_name?: string | null }
export type CreditPipelineDecision = { phase: 'ANALISIS' | 'KOMITE'; decision: 'LOLOS' | 'TIDAK_LOLOS'; decided_by: string; decided_by_name?: string | null; decided_at: string }
export type CreditReferralFollowUp = {
  id: number
  created_at: string
  follow_up_date: string
  method: 'TELEPON' | 'WHATSAPP' | 'KUNJUNGAN' | 'LAINNYA'
  phase: 'SEBELUM_RAC' | 'PIPELINE'
  result: string
  next_step: string | null
  next_follow_up_date: string | null
  interest_status?: CreditFollowUpInterestStatus | null
  product_name?: string | null
  agreement_status?: CreditFollowUpAgreementStatus | null
  requested_amount?: string | null
  pipeline_issue?: string | null
  photos?: Array<{ id: number; file_name: string }>
  created_by: string
  created_by_name?: string | null
}
export type CreditFollowUpInterestStatus = 'BERMINAT' | 'MEMPERTIMBANGKAN' | 'TIDAK_BERMINAT' | 'BELUM_DIKETAHUI'
export type CreditFollowUpAgreementStatus = 'BELUM_DIPUTUSKAN' | 'SEPAKAT' | 'TIDAK_SEPAKAT'
export type CreditFollowUpDraft = {
  method: 'TELEPON' | 'WHATSAPP' | 'KUNJUNGAN' | 'LAINNYA'
  result: string
  interest_status: CreditFollowUpInterestStatus
  product_name: string
  agreement_status: CreditFollowUpAgreementStatus
  requested_amount: string
  next_step: string
  next_follow_up_date: string
  pipeline_issue: string
}
export type CreditFollowUpPhotoDraft = { data_url: string; file_name: string; mime_type: string }
export type CreditWorkflowBootstrap = {
  offices: CreditWorkflowOffice[]
  permissions: {
    can_view_referrals: boolean
    can_input: boolean
    can_view_pipeline: boolean
    can_view_pipeline_recommendations: boolean
    can_view_agenda: boolean
    can_assign: boolean
    can_manage_products: boolean
    can_initial_follow_up: boolean
    can_decide_rac: boolean
    can_pipeline_follow_up: boolean
    can_finalize_pipeline: boolean
    can_decide_pipeline: boolean
    is_credit_ao: boolean
  }
}

type Envelope<T> = { status: number; message?: string; data?: T | null }

const pendingGetRequests = new Map<string, Promise<unknown>>()

export class CreditWorkflowError extends Error {
  readonly status?: number

  constructor(message: string, status?: number) {
    super(message)
    this.name = 'CreditWorkflowError'
    this.status = status
  }
}

async function request<T>(basePath: string, action: string, options?: { query?: Record<string, string>; body?: unknown }) {
  const apiAction = action.startsWith('credit_workflow_') || action.startsWith('master_') ? action : `credit_workflow_${action}`
  const params = new URLSearchParams({ action: apiAction, ...(options?.query || {}) })
  const url = `${basePath.replace(/\/$/, '')}/index.php?url=api/index&${params}`
  const isGet = !options?.body
  const pendingRequest = isGet ? pendingGetRequests.get(url) : undefined
  if (pendingRequest) return pendingRequest as Promise<T>

  const requestPromise = (async () => {
    let response: Response
    try {
      response = await fetch(url, {
        method: isGet ? 'GET' : 'POST',
        credentials: 'include',
        headers: { Accept: 'application/json', ...(!isGet ? { 'Content-Type': 'application/json' } : {}) },
        body: !isGet ? JSON.stringify(options?.body) : undefined,
      })
    } catch {
      throw new CreditWorkflowError('Layanan referal kredit tidak dapat dihubungi. Periksa koneksi lalu coba lagi.')
    }
    let payload: Envelope<T>
    try {
      payload = await response.json() as Envelope<T>
    } catch {
      throw new CreditWorkflowError('Respons layanan referal kredit tidak dapat dibaca.', response.status)
    }
    if (!response.ok || payload.status < 200 || payload.status >= 300 || payload.data === undefined) {
      throw new CreditWorkflowError(payload.message || 'Permintaan referal kredit gagal.', response.status)
    }
    return payload.data as T
  })()

  if (!isGet) return requestPromise
  pendingGetRequests.set(url, requestPromise)
  try {
    return await requestPromise
  } finally {
    if (pendingGetRequests.get(url) === requestPromise) pendingGetRequests.delete(url)
  }
}

export async function loadCreditWorkflow(basePath: string): Promise<CreditWorkflowBootstrap> {
  const workflow = await request<Omit<CreditWorkflowBootstrap, 'offices'>>(basePath, 'bootstrap')
  return { ...workflow, offices: [] }
}
export async function loadCreditWorkflowOffices(basePath: string) {
  const branchMaster = await request<{ all: CreditWorkflowOffice[] }>(basePath, 'master_kode_kantor')
  return branchMaster.all.filter((office) => office.kode_kantor !== '000')
}
export const loadCreditReferrals = (basePath: string, view: 'referrals' | 'pipeline', search = '', includeNames = true) =>
  request<{ items: CreditReferral[] }>(basePath, 'list', { query: { view, search, include_names: includeNames ? '1' : '0' } })
export const loadCreditAgenda = (basePath: string) =>
  request<{ items: CreditReferral[] }>(basePath, 'agenda')
export const loadCreditReferral = (basePath: string, id: number) =>
  request<CreditReferral>(basePath, 'detail', { query: { id: String(id) } })
export const saveCreditRealizationAccount = (basePath: string, body: { referral_id: number; no_rekening: string; simulation_scenario?: 'MATCH_110' | 'MATCH_080' | 'NO_MATCH' | 'API_ERROR' }) =>
  request<{ no_rekening: string; realization_checked_at: string | null; realization_match: CreditRealizationMatch | null; simulation?: boolean; check_status: 'MATCHED' | 'NOT_FOUND' | 'ERROR' | 'FINALIZED' | 'RECENTLY_CHECKED' | 'WAITING_COMMITTEE' | 'NO_ACCOUNT' | 'DISABLED' | 'SIMULATED_MATCH' | 'SIMULATED_NOT_FOUND' | 'SIMULATED_ERROR' }>(basePath, 'realization_account_save', { body })
export const loadCreditRealizationMode = (basePath: string) => request<CreditRealizationModeSettings>(basePath, 'realization_mode')
export const saveCreditRealizationMode = (basePath: string, mode: CreditRealizationMode) => request<{ mode: CreditRealizationMode }>(basePath, 'realization_mode_save', { body: { mode } })
export const loadCreditPipelineRecommendations = (basePath: string, query: { closing_date: string; actual_date?: string; breakdown_by: 'CABANG' | 'KANKAS' | 'AO'; kolektibilitas: string; kode_kantor?: string }) =>
  request<CreditPipelineRecommendationResponse>(basePath, 'pipeline_recommendations', { query })
export async function loadCreditAos(basePath: string, kodeKantor: string) {
  const items = await request<CreditWorkflowAo[]>(basePath, 'master_pegawai_ao', {
    query: { kode_kantor: kodeKantor, group_jabatan: 'AO Kredit', tipe: 'kredit' },
  })
  return { items }
}
export const createCreditReferral = (basePath: string, body: { customer_name: string; phone_number: string; business_summary?: string; location_note?: string; referral_reason: string; estimated_loan_amount?: string; kode_kantor: string }) =>
  request<{ id: number; assigned_to: string | null }>(basePath, 'create', { body })
export const assignCreditReferral = (basePath: string, body: { referral_id: number; assigned_to: string }) =>
  request<null>(basePath, 'assign', { body })
export const addCreditReferralFollowUp = (basePath: string, body: CreditFollowUpDraft & { referral_id: number; follow_up_date?: string }, photos: CreditFollowUpPhotoDraft[] = []) =>
  request<{ id: number }>(basePath, 'follow_up', { body: { ...body, photos } })
export const completeCreditSurvey = (basePath: string, referral_id: number) =>
  request<null>(basePath, 'survey_complete', { body: { referral_id } })
export const saveCreditPipelineDecision = (basePath: string, body: { referral_id: number; phase: 'ANALISIS' | 'KOMITE'; decision: 'LOLOS' | 'TIDAK_LOLOS' }) =>
  request<null>(basePath, 'pipeline_decision', { body })
export const startCreditCollection = (basePath: string, referral_id: number) =>
  request<CreditReferral>(basePath, 'collection_start', { body: { referral_id } })
export const updateCreditCollectionItem = (basePath: string, body: { referral_id: number; item_id: number; action?: 'VALID' | 'PERLU_PERBAIKAN' | 'TIDAK_BERLAKU'; review_note?: string; item_status?: 'DIMINTA' | 'DITERIMA'; value_text?: string; ao_note?: string; file_base64?: string; file_name?: string; mime_type?: string }) =>
  request<null>(basePath, 'collection_item', { body })
export const submitCreditCollection = (basePath: string, referral_id: number) =>
  request<null>(basePath, 'collection_submit', { body: { referral_id } })
export const approveCreditCollection = (basePath: string, referral_id: number) =>
  request<null>(basePath, 'collection_approve', { body: { referral_id } })
export const saveCreditReferralRac = (basePath: string, body: { referral_id: number; rac_result: 'LOLOS' | 'TIDAK_LOLOS'; rac_note?: string }) =>
  request<null>(basePath, 'rac', { body })
export const finalizeCreditReferral = (basePath: string, body: { referral_id: number; final_outcome: 'KREDIT_TERJADI' | 'TIDAK_MENJADI_KREDIT'; final_note?: string }) =>
  request<null>(basePath, 'finalize', { body })
