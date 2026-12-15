export type PhPtpNotification = {
  visit_id: number
  ph_account_id: number
  nomor_rekening: string
  nama_nasabah: string
  kode_kantor: string
  nama_kantor: string
  closing_date: string
  tanggal_janji: string
  nominal_janji: string | null
  employee_id: string
  employee_name: string
}

export type PhPtpNotificationResponse = {
  items: PhPtpNotification[]
  today: string
  through_date: string
  assigned_only: boolean
}

type ApiEnvelope<T> = { status?: number; message?: string; data?: T | null }

export async function loadPhPtpNotifications(basePath: string): Promise<PhPtpNotificationResponse> {
  let response: Response
  try {
    response = await fetch(`${basePath.replace(/\/$/, '')}/index.php?url=api/index&action=collection_ph_promise_notifications`, {
      method: 'GET',
      credentials: 'include',
      headers: { Accept: 'application/json' },
    })
  } catch {
    throw new Error('Notifikasi janji PTP gagal dimuat. Periksa koneksi lalu coba lagi.')
  }

  let payload: ApiEnvelope<PhPtpNotificationResponse>
  try {
    payload = await response.json() as ApiEnvelope<PhPtpNotificationResponse>
  } catch {
    throw new Error('Respons notifikasi janji PTP tidak dapat dibaca.')
  }
  if (!response.ok || payload.status !== 200 || !payload.data) {
    throw new Error(payload.message || 'Notifikasi janji PTP gagal dimuat.')
  }
  return payload.data
}
