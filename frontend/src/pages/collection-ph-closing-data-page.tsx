import { useRef, useState } from 'react'
import { CalendarDays, CheckCircle2, Database, Download, FileSpreadsheet, LoaderCircle, ShieldCheck, Upload, UsersRound } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { PageHeader } from '@/components/page-header'
import { collectionNavigationLabels } from '@/components/collection-navigation'
import { appContext } from '@/lib/app-context'
import { exportPhSnapshot, importPhSnapshotBatch, importPhTeamAccounts, type PhSnapshotImportMode, type PhTeamImportResult } from '@/lib/collection-ph-snapshot-api'
import { parsePhSnapshotFile, type PhSnapshotImportRow } from '@/lib/collection-ph-snapshot-import'
import { parseCollectionPhDpkFile } from '@/lib/collection-ph-dpk-import'

const countFormatter = new Intl.NumberFormat('id-ID')
const batchSize = 500

function defaultClosingDate() {
  const now = new Date()
  const previousMonthEnd = new Date(now.getFullYear(), now.getMonth(), 0)
  return `${previousMonthEnd.getFullYear()}-${String(previousMonthEnd.getMonth() + 1).padStart(2, '0')}-${String(previousMonthEnd.getDate()).padStart(2, '0')}`
}

function fileHash(file: File) {
  if (!globalThis.crypto?.subtle) throw new Error('Browser tidak menyediakan checksum workbook. Buka Visitin lewat HTTPS lalu coba lagi.')
  return file.arrayBuffer().then(async (buffer) => {
    const digest = await crypto.subtle.digest('SHA-256', buffer)
    return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
  })
}

function saveDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.append(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function CollectionPhClosingDataPage() {
  const basePath = (appContext?.basePath || '').replace(/\/$/, '')
  const fileInputRef = useRef<HTMLInputElement>(null)
  const teamFileInputRef = useRef<HTMLInputElement>(null)
  const [closingDate, setClosingDate] = useState(defaultClosingDate)
  const [mode, setMode] = useState<PhSnapshotImportMode>('insert_missing')
  const [file, setFile] = useState<File | null>(null)
  const [rows, setRows] = useState<PhSnapshotImportRow[]>([])
  const [parseError, setParseError] = useState('')
  const [actionError, setActionError] = useState('')
  const [isParsing, setIsParsing] = useState(false)
  const [isExporting, setIsExporting] = useState(false)
  const [isImporting, setIsImporting] = useState(false)
  const [processedRows, setProcessedRows] = useState(0)
  const [result, setResult] = useState<{ inserted: number; updated: number; skipped: number } | null>(null)
  const [teamType, setTeamType] = useState<'' | 'dpk' | 'task_force'>('')
  const [teamFile, setTeamFile] = useState<File | null>(null)
  const [teamAccounts, setTeamAccounts] = useState<string[]>([])
  const [teamParseError, setTeamParseError] = useState('')
  const [teamActionError, setTeamActionError] = useState('')
  const [teamIsParsing, setTeamIsParsing] = useState(false)
  const [teamIsImporting, setTeamIsImporting] = useState(false)
  const [teamResult, setTeamResult] = useState<{ team: 'dpk' | 'task_force'; data: PhTeamImportResult } | null>(null)

  async function selectFile(selected: File | undefined) {
    setFile(null)
    setRows([])
    setParseError('')
    setActionError('')
    setResult(null)
    if (!selected) return
    setIsParsing(true)
    try {
      const parsedRows = await parsePhSnapshotFile(selected, closingDate)
      setFile(selected)
      setRows(parsedRows)
    } catch (error) {
      setParseError(error instanceof Error ? error.message : 'Workbook tidak dapat dibaca.')
    } finally {
      setIsParsing(false)
    }
  }

  function changeClosingDate(value: string) {
    setClosingDate(value)
    setFile(null)
    setRows([])
    setParseError('')
    setActionError('')
    setResult(null)
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  async function exportSnapshot() {
    setActionError('')
    setIsExporting(true)
    try {
      const blob = await exportPhSnapshot(basePath, closingDate)
      saveDownload(blob, `nominatif-hapus-buku-${closingDate}.xlsx`)
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Ekspor nominatif gagal.')
    } finally {
      setIsExporting(false)
    }
  }

  async function importSnapshot() {
    if (!file || !rows.length) return
    setActionError('')
    setResult(null)
    setProcessedRows(0)
    setIsImporting(true)
    let inserted = 0
    let updated = 0
    let skipped = 0
    let processed = 0
    try {
      const sourceHash = await fileHash(file)
      for (let start = 0; start < rows.length; start += batchSize) {
        const batch = rows.slice(start, start + batchSize)
        const response = await importPhSnapshotBatch(basePath, {
          created: closingDate,
          mode,
          source_file_name: file.name,
          source_sha256: sourceHash,
          rows: batch,
        })
        inserted += response.inserted_count
        updated += response.updated_count
        skipped += response.skipped_count
        processed += response.processed_count
        setProcessedRows(processed)
      }
      setResult({ inserted, updated, skipped })
    } catch (error) {
      const prefix = processed > 0 ? `Sebagian import sudah tersimpan (${countFormatter.format(processed)} rekening diproses). ` : ''
      setActionError(prefix + (error instanceof Error ? error.message : 'Import nominatif gagal.'))
      if (processed > 0) setResult({ inserted, updated, skipped })
    } finally {
      setIsImporting(false)
    }
  }

  async function selectTeamFile(selected: File | undefined) {
    setTeamFile(null)
    setTeamAccounts([])
    setTeamParseError('')
    setTeamActionError('')
    setTeamResult(null)
    if (!selected) return
    setTeamIsParsing(true)
    try {
      setTeamAccounts(await parseCollectionPhDpkFile(selected))
      setTeamFile(selected)
    } catch (error) {
      setTeamParseError(error instanceof Error ? error.message : 'File rekening tidak dapat dibaca.')
    } finally {
      setTeamIsParsing(false)
    }
  }

  async function importTeam() {
    if (!teamType || !teamFile || !teamAccounts.length || teamIsImporting) return
    setTeamActionError('')
    setTeamResult(null)
    setTeamIsImporting(true)
    try {
      const data = await importPhTeamAccounts(basePath, {
        team_type: teamType,
        accounts: teamAccounts,
        source_file_name: teamFile.name,
      })
      setTeamResult({ team: teamType, data })
    } catch (error) {
      setTeamActionError(error instanceof Error ? error.message : 'Import tim pengelola gagal.')
    } finally {
      setTeamIsImporting(false)
    }
  }

  function downloadTeamTemplate() {
    const blob = new Blob(['\uFEFFNomor Rekening\r\n'], { type: 'text/csv;charset=utf-8' })
    saveDownload(blob, 'template-rekening-tim-pengelola.csv')
  }

  const progress = rows.length ? Math.min(100, Math.round((processedRows / rows.length) * 100)) : 0

  return (
    <div className="page-stack">
      <PageHeader
        title={collectionNavigationLabels.phClosingData}
        description="Unduh atau masukkan nominatif Hapus Buku untuk tanggal Closing tertentu."
      />

      <Card>
        <CardHeader className="border-b">
          <div className="flex items-start gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <Database size={19} />
            </span>
            <div className="min-w-0 flex-1">
              <CardTitle>Kelola snapshot nominatif</CardTitle>
              <CardDescription className="mt-1">
                Pilih Closing untuk mengekspor datanya atau mengimpor baris nominatif yang tertinggal.
              </CardDescription>
            </div>
            <Badge variant="outline" className="shrink-0">Akses sementara · 102-119</Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-5 pt-4">
          <div className="grid gap-4 md:grid-cols-[minmax(220px,320px)_1fr] md:items-end">
            <div className="space-y-2">
              <Label htmlFor="ph-snapshot-closing">Tanggal Closing</Label>
              <Input id="ph-snapshot-closing" type="date" value={closingDate} onChange={(event) => changeClosingDate(event.target.value)} />
            </div>
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" onClick={() => void exportSnapshot()} disabled={!closingDate || isExporting || isImporting || isParsing}>
                {isExporting ? <LoaderCircle size={16} className="animate-spin" /> : <Download size={16} />}
                Unduh nominatif Excel
              </Button>
              <Button type="button" variant="outline" onClick={() => fileInputRef.current?.click()} disabled={!closingDate || isParsing || isImporting || isExporting}>
                {isParsing ? <LoaderCircle size={16} className="animate-spin" /> : <FileSpreadsheet size={16} />}
                Pilih workbook
              </Button>
              <input
                ref={fileInputRef}
                className="hidden"
                type="file"
                accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                onChange={(event) => void selectFile(event.target.files?.[0])}
              />
            </div>
          </div>

          <div className="grid gap-4 rounded-lg border bg-muted/20 p-4 md:grid-cols-[minmax(260px,380px)_1fr] md:items-end">
            <div className="space-y-2">
              <Label htmlFor="ph-snapshot-mode">Perlakuan rekening pada file</Label>
              <Select value={mode} onValueChange={(value) => setMode(value as PhSnapshotImportMode)}>
                <SelectTrigger id="ph-snapshot-mode"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="insert_missing">Tambah rekening yang belum ada</SelectItem>
                  <SelectItem value="upsert">Tambah dan perbarui rekening yang cocok</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <p className="text-sm text-muted-foreground">
              {mode === 'insert_missing'
                ? 'Rekening yang sudah tercatat pada Closing ini dilewati. Data lain tidak disentuh.'
                : 'Rekening yang cocok diperbarui dan rekening baru ditambahkan. Rekening yang tidak ada di file tetap tersimpan.'}
            </p>
          </div>

          {file && rows.length > 0 && <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border px-4 py-3">
            <div className="flex min-w-0 items-center gap-3">
              <FileSpreadsheet size={18} className="shrink-0 text-primary" />
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">{file.name}</p>
                <p className="text-xs text-muted-foreground">{countFormatter.format(rows.length)} rekening siap diproses untuk Closing {closingDate}</p>
              </div>
            </div>
            <Button type="button" onClick={() => void importSnapshot()} disabled={isImporting || isParsing || isExporting}>
              {isImporting ? <LoaderCircle size={16} className="animate-spin" /> : <Upload size={16} />}
              {isImporting ? `Mengimpor ${countFormatter.format(processedRows)} / ${countFormatter.format(rows.length)}` : 'Mulai import'}
            </Button>
          </div>}

          {isImporting && <div className="space-y-2" role="status" aria-live="polite">
            <div className="h-2 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-primary transition-[width]" style={{ width: `${progress}%` }} /></div>
            <p className="text-xs text-muted-foreground">Batch tersimpan bertahap. Jika koneksi terputus, impor file yang sama lagi untuk melanjutkan; mode tambah akan melewati rekening yang sudah masuk.</p>
          </div>}

          {parseError && <p className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive" role="alert">{parseError}</p>}
          {actionError && <p className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive" role="alert">{actionError}</p>}
          {result && <div className="flex items-start gap-2 rounded-md border border-emerald-600/20 bg-emerald-600/5 px-3 py-3 text-sm" role="status">
            <CheckCircle2 size={17} className="mt-0.5 shrink-0 text-emerald-700" />
            <p>Import selesai: {countFormatter.format(result.inserted)} rekening ditambahkan, {countFormatter.format(result.updated)} diperbarui, dan {countFormatter.format(result.skipped)} dilewati.</p>
          </div>}
        </CardContent>
      </Card>

      <Card size="sm">
        <CardContent className="flex items-start gap-3 py-3">
          <CalendarDays size={17} className="mt-0.5 shrink-0 text-muted-foreground" />
          <p className="text-sm text-muted-foreground">
            Workbook harus memuat header nominatif PH dan kolom Created dengan tanggal Closing yang sama. Import menyimpan data bertahap per 500 rekening dan tidak menghapus baris lain.
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="border-b">
          <div className="flex items-start gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <UsersRound size={19} />
            </span>
            <div className="min-w-0 flex-1">
              <CardTitle>Impor tim pengelola rekening</CardTitle>
              <CardDescription className="mt-1">
                Pilih tim untuk mengatur klasifikasi rekening dari file Excel atau CSV.
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4 pt-4">
          <div className="grid gap-4 md:grid-cols-[minmax(220px,300px)_1fr] md:items-end">
            <div className="space-y-2">
              <Label htmlFor="ph-team-type">Tim pengelola</Label>
              <Select value={teamType} onValueChange={(value) => { setTeamType(value as 'dpk' | 'task_force'); setTeamResult(null); setTeamActionError('') }}>
                <SelectTrigger id="ph-team-type"><SelectValue placeholder="Pilih tim pengelola" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="dpk">DPK</SelectItem>
                  <SelectItem value="task_force">Task Force</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" onClick={downloadTeamTemplate} disabled={teamIsImporting || teamIsParsing}>
                <Download size={16} />
                Unduh template
              </Button>
              <Button type="button" variant="outline" onClick={() => teamFileInputRef.current?.click()} disabled={teamIsParsing || teamIsImporting}>
                {teamIsParsing ? <LoaderCircle size={16} className="animate-spin" /> : <FileSpreadsheet size={16} />}
                Pilih file rekening
              </Button>
              <input
                ref={teamFileInputRef}
                className="hidden"
                type="file"
                accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                onChange={(event) => void selectTeamFile(event.target.files?.[0])}
              />
            </div>
          </div>

          <p className="rounded-lg border bg-muted/20 px-4 py-3 text-sm text-muted-foreground">
            {teamType === 'dpk'
              ? 'Impor DPK mengganti seluruh daftar DPK saat ini dengan rekening pada file.'
              : teamType === 'task_force'
                ? 'Impor Task Force mengeluarkan rekening pada file dari daftar DPK. Rekening yang tidak ada di file tetap pada klasifikasi sebelumnya.'
                : 'Template berisi satu kolom. Isi nomor rekening 12 digit pada kolom pertama, lalu pilih tim sebelum mengimpor.'}
          </p>

          {teamFile && teamAccounts.length > 0 && <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border px-4 py-3">
            <div className="flex min-w-0 items-center gap-3">
              <FileSpreadsheet size={18} className="shrink-0 text-primary" />
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">{teamFile.name}</p>
                <p className="text-xs text-muted-foreground">{countFormatter.format(teamAccounts.length)} rekening siap diproses</p>
              </div>
            </div>
            <Button type="button" onClick={() => void importTeam()} disabled={!teamType || teamIsImporting || teamIsParsing}>
              {teamIsImporting ? <LoaderCircle size={16} className="animate-spin" /> : <Upload size={16} />}
              {teamIsImporting ? 'Memproses rekening' : `Import ${teamType === 'dpk' ? 'DPK' : teamType === 'task_force' ? 'Task Force' : 'tim'}`}
            </Button>
          </div>}

          {teamParseError && <p className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive" role="alert">{teamParseError}</p>}
          {teamActionError && <p className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive" role="alert">{teamActionError}</p>}
          {teamResult && <div className="flex items-start gap-2 rounded-md border border-emerald-600/20 bg-emerald-600/5 px-3 py-3 text-sm" role="status">
            <CheckCircle2 size={17} className="mt-0.5 shrink-0 text-emerald-700" />
            <p>{teamResult.team === 'dpk'
              ? `Daftar DPK diperbarui: ${countFormatter.format(teamResult.data.imported_count ?? 0)} rekening dimuat.`
              : `Task Force diproses: ${countFormatter.format(teamResult.data.reclassified_count ?? 0)} rekening dipindahkan dari DPK; ${countFormatter.format(teamResult.data.not_in_dpk_count ?? 0)} rekening memang sudah bukan DPK.`}</p>
          </div>}
        </CardContent>
      </Card>

      <div className="flex items-center gap-2 px-1 text-xs text-muted-foreground">
        <ShieldCheck size={14} />
        <span>Halaman dan endpoint import/export hanya tersedia untuk pegawai 102-119.</span>
      </div>
    </div>
  )
}
