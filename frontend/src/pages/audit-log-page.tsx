import { useEffect, useState } from 'react'
import { ChevronLeft, ChevronRight, Search, ShieldCheck } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { FilterMenuSelect } from '@/components/filter-menu-select'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
import { PageHeader } from '@/components/page-header'
import { collectionNavigationLabels } from '@/components/collection-navigation'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { appContext } from '@/lib/app-context'

type AuditEvent = {
  id: number
  actor_employee_id: string
  actor_name: string
  event_key: string
  entity_type: string
  entity_id: string | null
  summary: string
  metadata: Record<string, unknown> | null
  created_at: string
}

function describeMetadata(metadata: Record<string, unknown> | null) {
  if (!metadata) return ''
  const parts: string[] = []
  if (typeof metadata.target === 'string' && metadata.target) parts.push(metadata.target)
  if (typeof metadata.target_count === 'number') parts.push(`${metadata.target_count} pegawai`)
  if (typeof metadata.visit_action === 'string') parts.push(`Tindakan ${metadata.visit_action}`)
  if (typeof metadata.visit_type === 'string') parts.push(metadata.visit_type)
  if (typeof metadata.visit_location === 'string') parts.push(metadata.visit_location)
  if (typeof metadata.office_code === 'string' && metadata.office_code) parts.push(`Kantor ${metadata.office_code}`)
  if (Array.isArray(metadata.feature_keys)) {
    const menuLabels: Record<string, string> = {
      'visitin:page:home': 'Dashboard',
      'visitin:page:ph_visits': 'Rekap PH',
      'visitin:page:ph_report': 'Laporan PH per KC',
      'visitin:page:hapus_buku': 'Hapus Buku',
      'visitin:page:collection_be': 'BE 180+',
      'visitin:page:collection_fe': 'FE >30',
      'visitin:page:collection_sc': 'SC 0-30',
    }
    const menus = metadata.feature_keys
      .filter((key): key is string => typeof key === 'string')
      .map((key) => menuLabels[key] || key)
    if (menus.length) parts.push(`Menu: ${menus.join(', ')}`)
  }
  return parts.join(' · ')
}

type AuditResponse = {
  items: AuditEvent[]
  pagination: { page: number; per_page: number; total_rows: number; total_pages: number }
  timezone: 'Asia/Jakarta'
}

type ApiEnvelope = { status: number; message?: string; data?: AuditResponse | null }
type LoadState = 'loading' | 'ready' | 'error'

const eventLabels: Record<string, string> = {
  'auth.login': 'Login',
  'auth.logout': 'Logout',
  'rbac.permissions_saved': 'Akses menu diperbarui',
  'rbac.user_permissions_reset': 'Akses pegawai direset',
  'collection.ph_visit_created': 'Kunjungan PH dicatat',
}

const dateFormatter = new Intl.DateTimeFormat('id-ID', {
  dateStyle: 'medium',
  timeStyle: 'medium',
  timeZone: 'Asia/Jakarta',
})

function formatWib(value: string) {
  const date = new Date(`${value.replace(' ', 'T')}+07:00`)
  return Number.isNaN(date.getTime()) ? `${value} WIB` : `${dateFormatter.format(date)} WIB`
}

export function AuditLogPage() {
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [eventKey, setEventKey] = useState('all')
  const [fromDate, setFromDate] = useState('')
  const [toDate, setToDate] = useState('')
  const [page, setPage] = useState(1)
  const [refreshKey, setRefreshKey] = useState(0)
  const [data, setData] = useState<AuditResponse | null>(null)
  const [state, setState] = useState<LoadState>('loading')
  const [errorMessage, setErrorMessage] = useState('')
  const basePath = (appContext?.basePath || '').replace(/\/$/, '')

  useEffect(() => {
    const timer = window.setTimeout(() => setSearch(searchInput.trim()), 250)
    return () => window.clearTimeout(timer)
  }, [searchInput])

  useEffect(() => {
    const controller = new AbortController()
    const params = new URLSearchParams({ action: 'audit_log_list', page: String(page), per_page: '25' })
    if (search) params.set('q', search)
    if (eventKey !== 'all') params.set('event_key', eventKey)
    if (fromDate) params.set('from', fromDate)
    if (toDate) params.set('to', toDate)
    setState('loading')
    setErrorMessage('')

    fetch(`${basePath}/index.php?url=api/index&${params.toString()}`, {
      credentials: 'include',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    })
      .then(async (response) => {
        const payload = await response.json().catch(() => null) as ApiEnvelope | null
        if (!response.ok || payload?.status !== 200 || !payload.data) {
          throw new Error(payload?.message || 'Audit Log tidak dapat dimuat.')
        }
        setData(payload.data)
        setState('ready')
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === 'AbortError') return
        setErrorMessage(error instanceof Error ? error.message : 'Terjadi kesalahan saat memuat audit log.')
        setState('error')
      })
    return () => controller.abort()
  }, [basePath, eventKey, fromDate, page, refreshKey, search, toDate])

  function updateFilter<T>(setter: (value: T) => void, value: T) {
    setter(value)
    setPage(1)
  }

  const pagination = data?.pagination
  const firstRow = pagination && pagination.total_rows ? (pagination.page - 1) * pagination.per_page + 1 : 0
  const lastRow = pagination ? Math.min(pagination.page * pagination.per_page, pagination.total_rows) : 0

  return (
    <div className="page-stack">
      <PageHeader
        className="visit-page-intro"
        eyebrow={<div className="overline">Keamanan</div>}
        title={collectionNavigationLabels.auditLog}
        description="Riwayat aktivitas penting aplikasi, dicatat menggunakan waktu WIB."
        actions={<Badge variant="outline" className="gap-1.5"><ShieldCheck size={14} /> Akses terbatas</Badge>}
      />

      <Card className="panel-card">
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 border-b py-4">
          <div><CardTitle className="text-base">Aktivitas</CardTitle><p className="mt-1 text-sm text-muted-foreground">Login, perubahan akses, dan pencatatan kunjungan PH.</p></div>
          <Button variant="outline" size="sm" onClick={() => setRefreshKey((value) => value + 1)}>Muat ulang</Button>
        </CardHeader>
        <CardContent className="space-y-4 p-4 sm:p-5">
          <div className="grid gap-3 md:grid-cols-[minmax(220px,1fr)_210px_160px_160px]">
            <div className="space-y-1.5"><Label htmlFor="audit-search">Cari aktivitas</Label><div className="relative"><Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><Input id="audit-search" className="pl-9" placeholder="Pegawai, ID, atau ringkasan" value={searchInput} onChange={(event) => updateFilter(setSearchInput, event.target.value)} /></div></div>
            <div className="space-y-1.5"><Label htmlFor="audit-event-filter">Jenis aktivitas</Label><FilterMenuSelect id="audit-event-filter" ariaLabel="Filter jenis aktivitas" value={eventKey} onValueChange={(value) => updateFilter(setEventKey, value)} className="w-full" options={[{ value: 'all', label: 'Semua aktivitas' }, ...Object.entries(eventLabels).map(([key, label]) => ({ value: key, label }))]} /></div>
            <div className="space-y-1.5"><Label htmlFor="audit-from">Dari tanggal</Label><Input id="audit-from" type="date" value={fromDate} onChange={(event) => updateFilter(setFromDate, event.target.value)} /></div>
            <div className="space-y-1.5"><Label htmlFor="audit-to">Sampai tanggal</Label><Input id="audit-to" type="date" value={toDate} onChange={(event) => updateFilter(setToDate, event.target.value)} /></div>
          </div>

          {state === 'loading' && <div className="space-y-2">{Array.from({ length: 5 }, (_, index) => <Skeleton className="h-12 w-full" key={index} />)}</div>}
          {state === 'error' && <div className="rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-8 text-center"><strong className="text-sm">Audit Log gagal dimuat</strong><p className="mt-1 text-sm text-muted-foreground">{errorMessage}</p><Button className="mt-4" variant="outline" size="sm" onClick={() => setRefreshKey((value) => value + 1)}>Coba lagi</Button></div>}
          {state === 'ready' && data && data.items.length === 0 && <div className="rounded-lg border border-dashed px-4 py-12 text-center"><Search className="mx-auto size-5 text-muted-foreground" /><strong className="mt-3 block text-sm">Belum ada aktivitas</strong><p className="mt-1 text-sm text-muted-foreground">Ubah filter atau rentang tanggal untuk mencari data lain.</p></div>}
          {state === 'ready' && data && data.items.length > 0 && <>
            <div className="overflow-hidden rounded-lg border">
              <Table>
                <TableHeader><TableRow><TableHead>Waktu (WIB)</TableHead><TableHead>Pengguna</TableHead><TableHead>Aktivitas</TableHead><TableHead>Objek</TableHead><TableHead>Detail</TableHead></TableRow></TableHeader>
                <TableBody>{data.items.map((item) => <TableRow key={item.id}>
                  <TableCell className="min-w-44 text-xs text-muted-foreground">{formatWib(item.created_at)}</TableCell>
                  <TableCell className="min-w-44"><span className="block font-medium">{item.actor_name}</span><span className="text-xs text-muted-foreground">{item.actor_employee_id}</span></TableCell>
                  <TableCell className="min-w-48"><Badge variant="secondary">{eventLabels[item.event_key] || item.event_key}</Badge></TableCell>
                  <TableCell className="min-w-36 text-sm">{item.entity_type}{item.entity_id ? <span className="block text-xs text-muted-foreground">#{item.entity_id}</span> : null}</TableCell>
                  <TableCell className="min-w-52 whitespace-normal text-sm">{item.summary}{describeMetadata(item.metadata) && <span className="mt-1 block text-xs text-muted-foreground">{describeMetadata(item.metadata)}</span>}</TableCell>
                </TableRow>)}</TableBody>
              </Table>
            </div>
            <div className="flex flex-col gap-3 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
              <span>Menampilkan {firstRow}–{lastRow} dari {pagination?.total_rows.toLocaleString('id-ID')} aktivitas</span>
              <div className="flex items-center gap-2"><span>Halaman {pagination?.page} dari {pagination?.total_pages}</span><Button variant="outline" size="sm" onClick={() => setPage((value) => Math.max(1, value - 1))} disabled={page <= 1}><ChevronLeft className="size-4" /> Sebelumnya</Button><Button variant="outline" size="sm" onClick={() => setPage((value) => Math.min(pagination?.total_pages || 1, value + 1))} disabled={!pagination || page >= pagination.total_pages}>Berikutnya <ChevronRight className="size-4" /></Button></div>
            </div>
          </>}
        </CardContent>
      </Card>
    </div>
  )
}
