import type { PhSnapshotImportRow } from '@/lib/collection-ph-snapshot-import'

export type PhSnapshotImportMode = 'insert_missing' | 'upsert'
export type PhSnapshotImportResult = {
  inserted_count: number
  updated_count: number
  skipped_count: number
  processed_count: number
}
export type PhTeamImportResult = {
  imported_count?: number
  processed_count?: number
  reclassified_count?: number
  not_in_dpk_count?: number
  source_file_name: string
}

type ApiEnvelope<T> = { status?: number; message?: string; data?: T | null }

async function readEnvelope<T>(response: Response): Promise<T> {
  let payload: ApiEnvelope<T>
  try {
    payload = await response.json() as ApiEnvelope<T>
  } catch {
    throw new Error(`Respons server tidak dapat dibaca (HTTP ${response.status}).`)
  }
  if (!response.ok || payload.status !== 200 || payload.data == null) {
    throw new Error(payload.message || `Permintaan gagal (HTTP ${response.status}).`)
  }
  return payload.data
}

export async function exportPhSnapshot(basePath: string, created: string) {
  const params = new URLSearchParams({ action: 'collection_ph_snapshot_export', created })
  let response: Response
  try {
    response = await fetch(`${basePath}/index.php?url=api/index&${params.toString()}`, {
      credentials: 'include',
      headers: { Accept: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet, application/json' },
    })
  } catch {
    throw new Error('Ekspor gagal terhubung ke server. Coba lagi.')
  }
  const blob = await response.blob()
  const signature = new Uint8Array(await blob.slice(0, 4).arrayBuffer())
  const isZip = signature[0] === 0x50 && signature[1] === 0x4b
    && [0x03, 0x05, 0x07].includes(signature[2]) && [0x04, 0x06, 0x08].includes(signature[3])
  if (!response.ok || !isZip) {
    let message = `Ekspor nominatif gagal (HTTP ${response.status}).`
    try {
      const payload = JSON.parse(await blob.text()) as ApiEnvelope<unknown>
      if (payload.message) message = payload.message
    } catch {
      // Keep the clear fallback when nginx/PHP responds with an HTML error page.
    }
    throw new Error(message)
  }
  return blob
}

export async function importPhSnapshotBatch(
  basePath: string,
  input: {
    created: string
    mode: PhSnapshotImportMode
    source_file_name: string
    source_sha256: string
    rows: PhSnapshotImportRow[]
  },
) {
  const params = new URLSearchParams({ action: 'collection_ph_snapshot_import' })
  let response: Response
  try {
    response = await fetch(`${basePath}/index.php?url=api/index&${params.toString()}`, {
      method: 'POST',
      credentials: 'include',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    })
  } catch {
    throw new Error('Import batch gagal terhubung ke server.')
  }
  return readEnvelope<PhSnapshotImportResult>(response)
}

export async function importPhTeamAccounts(
  basePath: string,
  input: { team_type: 'dpk' | 'task_force'; accounts: string[]; source_file_name: string },
) {
  const params = new URLSearchParams({ action: 'collection_ph_team_import' })
  let response: Response
  try {
    response = await fetch(`${basePath}/index.php?url=api/index&${params.toString()}`, {
      method: 'POST',
      credentials: 'include',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    })
  } catch {
    throw new Error('Import tim gagal terhubung ke server.')
  }
  return readEnvelope<PhTeamImportResult>(response)
}
