export type AoCreditPortfolioItem = {
  no_rekening: string
  nama_nasabah: string
  kode_kantor: string
  branch_name: string | null
  alamat: string | null
  kode_ao: string | null
  ao_employee_id: string | null
  nama_ao: string | null
  tgl_jatuh_tempo: string | null
  bd_closing: number | string
  dpd_closing: number | string
  bd_sekarang: number | string
  dpd_sekarang: number | string
  tunggakan_pokok_skrg: number | string
  tunggakan_bunga_skrg: number | string
  totung_skrg: number | string
  bucket_sekarang: string | null
  bayar_skrg: number | string
  run_off_percent: number | string
  pergerakan_status: string | null
  status_bayar_jt: string | null
  target_pokok_awal_bulan: number | string
}

export type AoCreditPortfolioResponse = {
  items: AoCreditPortfolioItem[]
  summary: {
    total_noa: number
    total_bd_closing: number
    total_totung_skrg: number
    total_target_pokok: number
    total_target_bunga: number
    total_run_off_pokok: number
    run_off_percent: number
  }
  filters: { closing_date: string; harian_date: string; periode_bulan: string }
  offices: Array<{ kode_kantor: string; nama_kantor: string }>
  pagination: { page: number; limit: number; total: number; total_pages: number }
}

export class AoCreditPortfolioApiError extends Error {
  readonly status?: number

  constructor(message: string, status?: number) {
    super(message)
    this.name = 'AoCreditPortfolioApiError'
    this.status = status
  }
}

export async function loadAoCreditPortfolio(
  basePath: string,
  params: URLSearchParams,
  signal?: AbortSignal,
): Promise<AoCreditPortfolioResponse> {
  params.set('action', 'ao_credit_portfolio_list')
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
    throw new AoCreditPortfolioApiError('Kelolaan AO Kredit gagal dimuat. Periksa koneksi lalu coba lagi.')
  }

  let payload: { status: number; message?: string; data?: AoCreditPortfolioResponse | null }
  try {
    payload = await response.json() as typeof payload
  } catch {
    throw new AoCreditPortfolioApiError('Respons server tidak dapat dibaca.', response.status)
  }
  if (!response.ok || payload.status !== 200 || !payload.data) {
    throw new AoCreditPortfolioApiError(payload.message || 'Kelolaan AO Kredit gagal dimuat.', response.status)
  }
  return payload.data
}
