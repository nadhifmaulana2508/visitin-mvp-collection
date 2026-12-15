export type CollectionSegment = 'BE' | 'FE' | 'SC'

export type CollectionAccount = {
  kode_kantor: string | null
  no_rekening: string | null
  nama_nasabah: string | null
  nama_kantor: string | null
  kode_ao: string | null
  nama_ao: string | null
  job_position_ao: string | null
  hari_menunggak_closing: number | string | null
  hari_menunggak_actual: number | string | null
  nominal_closing: string | null
  nominal_actual: string | null
  selisih_nominal: string | null
  hitung_berdasarkan: string | null
  kolektibilitas: string | null
  nilai_ckpn: string | null
  tunggakan_pokok: string | null
  tunggakan_bunga: string | null
  hari_menunggak_pokok: number | string | null
  hari_menunggak_bunga: number | string | null
  alamat: string | null
  kode_group1: string | null
  nama_kankas: string | null
  kode_group2: string | null
  tgl_jatuh_tempo: string | null
  va_mandiri: string | null
  va_permata: string | null
  kewajiban_angsuran_pokok: string | null
  kewajiban_angsuran_bunga: string | null
  angsuran_pokok_periode: string | null
  angsuran_bunga_periode: string | null
  angsuran_denda_periode: string | null
  diskon_bunga_periode: string | null
  total_transaksi_kredit: string | null
  status_pembayaran: 'SUDAH_BAYAR' | 'BELUM_BAYAR' | string | null
  status_portofolio: string | null
  wajib_cleansing: boolean | number | string | null
  keterangan_cleansing: string | null
}

export type CollectionScope = {
  type?: string | null
  office_codes?: string[] | null
  group_code?: string | null
  region_name?: string | null
  [key: string]: unknown
}

export type CollectionSegmentListResponse = {
  segment: CollectionSegment
  items: CollectionAccount[]
  summary: {
    total_noa: number | string | null
    total_nominal_closing: string | null
    total_nominal_actual: string | null
    selisih_nominal: string | null
    total_transaksi_kredit: string | null
    total_kewajiban_angsuran_pokok: string | null
    total_kewajiban_angsuran_bunga: string | null
    [key: string]: number | string | null | undefined
  }
  pagination: { page: number | null; limit: number | null; total: number | null; total_pages: number | null }
  closing_date: string | null
  actual_date: string | null
  kewajiban_snapshot_date: string | null
  scope: CollectionScope | null
}

export type CollectionSegmentDetailResponse = {
  segment: CollectionSegment
  item: CollectionAccount
  closing_date: string | null
  actual_date: string | null
  kewajiban_snapshot_date: string | null
  scope: CollectionScope | null
}

export class CollectionSegmentApiError extends Error {
  readonly status?: number

  constructor(message: string, status?: number) {
    super(message)
    this.name = 'CollectionSegmentApiError'
    this.status = status
  }
}

async function getData<T>(basePath: string, params: URLSearchParams, signal?: AbortSignal): Promise<T> {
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
    throw new CollectionSegmentApiError('Data Collection gagal dimuat. Periksa koneksi lalu coba lagi.')
  }

  let payload: { status: number; message?: string; data?: T | null }
  try {
    payload = await response.json() as typeof payload
  } catch {
    throw new CollectionSegmentApiError('Respons server tidak dapat dibaca.', response.status)
  }
  if (!response.ok || payload.status !== 200 || !payload.data) {
    throw new CollectionSegmentApiError(payload.message || 'Data Collection gagal dimuat.', response.status)
  }
  return payload.data
}

export function loadCollectionSegment(
  basePath: string,
  segment: CollectionSegment,
  params: URLSearchParams,
  signal?: AbortSignal,
) {
  params.set('action', 'collection_segment_list')
  params.set('segment', segment)
  return getData<CollectionSegmentListResponse>(basePath, params, signal)
}

export function loadCollectionSegmentDetail(
  basePath: string,
  segment: CollectionSegment,
  kodeKantor: string,
  noRekening: string,
  params: URLSearchParams,
  signal?: AbortSignal,
) {
  params.set('action', 'collection_segment_detail')
  params.set('segment', segment)
  params.set('kode_kantor', kodeKantor)
  params.set('no_rekening', noRekening)
  return getData<CollectionSegmentDetailResponse>(basePath, params, signal)
}
