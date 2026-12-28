import { appContext } from '@/lib/app-context'
import type { PhKorwilOption, PhOfficeOption } from '@/lib/collection-ph-api'
import { requireXlsxBlob } from '@/lib/xlsx-download'

export type PhPromiseItem = {
  visit_id: number
  ph_account_id: number
  nomor_rekening: string
  nama_nasabah: string
  kode_kantor: string
  nama_kantor: string
  kode_tindakan: string
  tanggal_janji: string
  nominal_janji: string | null
  recorded_at: string
  employee_id: string
  employee_name: string
  note: string
  promise_count: number
  promise_record_count: number
  fulfilled_count: number
  partial_count: number
  overdue_count: number
  due_today_count: number
  upcoming_count: number
  paid_amount: string
  outstanding_amount: string
  paid_amount_cents: number
  outstanding_amount_cents: number
  settlement_timing: 'early' | 'on_time' | 'late' | null
  outstanding_due_date: string | null
  closing_date: string
  amount_call: string | null
  last_payment_date: string | null
  last_payment_amount: string | null
  amount_call_available: boolean
}

export async function loadPhPromises(signal?: AbortSignal, account?: string): Promise<{ items: PhPromiseItem[]; offices: PhOfficeOption[]; korwils: PhKorwilOption[]; amount_call_actual_date?: string }> {
  const basePath = (appContext?.basePath || '').replace(/\/$/, '')
  const params = new URLSearchParams({ action: 'collection_ph_promise_list' })
  if (account) params.set('account', account)
  const response = await fetch(`${basePath}/index.php?url=api/index&${params.toString()}`, {
    credentials: 'same-origin',
    signal,
    headers: { Accept: 'application/json' },
  })
  let payload: { message?: string; data?: { items?: PhPromiseItem[]; offices?: PhOfficeOption[]; korwils?: PhKorwilOption[]; amount_call_actual_date?: string } }
  try {
    payload = await response.json()
  } catch {
    throw new Error('Respons daftar janji bayar tidak dapat dibaca.')
  }
  if (!response.ok) throw new Error(payload.message || 'Daftar janji bayar gagal dimuat.')
  return { items: payload.data?.items || [], offices: payload.data?.offices || [], korwils: payload.data?.korwils || [], amount_call_actual_date: payload.data?.amount_call_actual_date }
}

export async function exportPhPromisesExcel(basePath: string, params: URLSearchParams, signal?: AbortSignal): Promise<Blob> {
  params.set('action', 'collection_ph_promise_list')
  params.set('export_xlsx', '1')
  const response = await fetch(`${basePath.replace(/\/$/, '')}/index.php?url=api/index&${params.toString()}`, {
    method: 'GET',
    credentials: 'same-origin',
    headers: { Accept: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' },
    signal,
  })
  return requireXlsxBlob(response, 'Ekspor janji bayar gagal dibuat.')
}
