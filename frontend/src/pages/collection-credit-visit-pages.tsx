import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { ArrowLeft, ArrowRight, CalendarClock, ChevronLeft, ChevronRight, MapPin, Search, UserRound } from 'lucide-react'
import { CollectionSearchPopover } from '@/components/collection-toolbar-actions'
import { CollectionFiltersPopover } from '@/components/collection-office-filter'
import { FilterMenuSelect } from '@/components/filter-menu-select'
import { PageHeader } from '@/components/page-header'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { appContext } from '@/lib/app-context'
import { CreditVisitApiError, loadCreditVisit, loadCreditVisits, loadCreditVisitActionCatalog, type CreditVisit, type CreditVisitAction, type CreditVisitListResponse } from '@/lib/collection-credit-visit-api'

type RequestState = 'loading' | 'ready' | 'error' | 'forbidden' | 'unauthorized' | 'unavailable' | 'not-found'
const countFormatter = new Intl.NumberFormat('id-ID')

function localDate(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

function defaultClosingDate() {
  const now = new Date()
  return localDate(new Date(now.getFullYear(), now.getMonth(), 0))
}

function monthEndDate(value: string) {
  const [year, month] = value.split('-').map(Number)
  return Number.isFinite(year) && Number.isFinite(month) ? localDate(new Date(year, month, 0)) : value
}

function previousMonth(value: string) {
  const [year, month] = value.split('-').map(Number)
  if (!Number.isFinite(year) || !Number.isFinite(month)) return ''
  const date = new Date(year, month - 2, 1)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
}

function formatDate(value: string | null | undefined) {
  if (!value) return '—'
  const date = new Date(value.length === 10 ? `${value}T00:00:00` : value.replace(' ', 'T'))
  return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat('id-ID', { day: '2-digit', month: 'short', year: 'numeric' }).format(date)
}

function formatDateTime(value: string | null | undefined) {
  if (!value) return '—'
  const date = new Date(value.replace(' ', 'T'))
  return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short' }).format(date)
}

function formatCurrency(value: string | null | undefined) {
  if (value === null || value === undefined || value === '') return '—'
  const amount = Number(value)
  return Number.isFinite(amount) ? new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(amount) : '—'
}

function mapError(error: unknown): { state: RequestState; message: string } {
  if (error instanceof CreditVisitApiError) {
    if (error.status === 401) return { state: 'unauthorized', message: 'Sesi login sudah berakhir. Silakan masuk kembali.' }
    if (error.status === 403) return { state: 'forbidden', message: error.message }
    if (error.status === 404) return { state: 'not-found', message: error.message }
    if (error.status === 503) return { state: 'unavailable', message: error.message }
    return { state: 'error', message: error.message }
  }
  return { state: 'error', message: error instanceof Error ? error.message : 'Rekap kunjungan kredit gagal dimuat.' }
}

function visitHref(id: string, returnTo: string) {
  const params = new URLSearchParams({ return_to: returnTo })
  return `/collection/kredit/kunjungan/${encodeURIComponent(id)}?${params}`
}

export function CollectionCreditVisitRecapPage() {
  const basePath = (appContext?.basePath || '').replace(/\/$/, '')
  const [searchParams, setSearchParams] = useSearchParams()
  const today = localDate(new Date())
  const [closingDate, setClosingDate] = useState(searchParams.get('closing_date') || defaultClosingDate())
  const [actualDate, setActualDate] = useState(searchParams.get('actual_date') || today)
  const [korwil, setKorwil] = useState(searchParams.get('korwil') || 'all')
  const [office, setOffice] = useState(searchParams.get('kode_kantor') || 'all')
  const [actionType, setActionType] = useState(searchParams.get('jenis_tindakan') || '')
  const [actionCode, setActionCode] = useState(searchParams.get('kode_tindakan') || '')
  const [segmentFilter, setSegmentFilter] = useState(searchParams.get('segment') || '')
  const [search, setSearch] = useState(searchParams.get('q') || '')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [page, setPage] = useState(Math.max(1, Number(searchParams.get('page')) || 1))
  const [perPage, setPerPage] = useState(Math.max(1, Number(searchParams.get('per_page')) || 25))
  const [data, setData] = useState<CreditVisitListResponse | null>(null)
  const [state, setState] = useState<RequestState>('loading')
  const [errorMessage, setErrorMessage] = useState('')
  const [actionCatalog, setActionCatalog] = useState<CreditVisitAction[]>([])

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search.trim()), 250)
    return () => window.clearTimeout(timer)
  }, [search])

  const paramsKey = useMemo(() => {
    const params = new URLSearchParams({ closing_date: closingDate, actual_date: actualDate, page: String(page), per_page: String(perPage) })
    if (office !== 'all') params.set('kode_kantor', office)
    if (korwil !== 'all') params.set('korwil', korwil)
    if (actionType) params.set('jenis_tindakan', actionType)
    if (actionCode) params.set('kode_tindakan', actionCode)
    if (segmentFilter) params.set('segment', segmentFilter)
    if (debouncedSearch) params.set('q', debouncedSearch)
    return params.toString()
  }, [closingDate, actualDate, page, perPage, office, korwil, actionType, actionCode, segmentFilter, debouncedSearch])

  useEffect(() => {
    const nextParams = new URLSearchParams(paramsKey)
    if (nextParams.toString() !== searchParams.toString()) setSearchParams(nextParams, { replace: true })
  }, [paramsKey, searchParams, setSearchParams])

  useEffect(() => {
    const controller = new AbortController()
    setState('loading')
    setErrorMessage('')
    loadCreditVisits(basePath, new URLSearchParams(paramsKey), controller.signal)
      .then((result) => { setData(result); setState('ready') })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === 'AbortError') return
        const mapped = mapError(error)
        setState(mapped.state)
        setErrorMessage(mapped.message)
      })
    return () => controller.abort()
  }, [basePath, paramsKey])

  const allowedCatalogSegments = (data?.allowed_segments || []).join(',')
  useEffect(() => {
    const segments = allowedCatalogSegments.split(',').filter((value): value is 'BE' | 'FE' | 'SC' => ['BE', 'FE', 'SC'].includes(value))
    if (!segments.length) {
      setActionCatalog([])
      return
    }
    const controller = new AbortController()
    loadCreditVisitActionCatalog(basePath, segments[0], controller.signal)
      .then((catalog) => setActionCatalog([...catalog.items].sort((a, b) => a.urutan - b.urutan || a.kode_tindakan.localeCompare(b.kode_tindakan))))
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === 'AbortError') return
        setActionCatalog([])
      })
    return () => controller.abort()
  }, [allowedCatalogSegments, basePath])

  function resetFilters() {
    const now = localDate(new Date())
    setClosingDate(defaultClosingDate())
    setActualDate(now)
    setKorwil('all')
    setOffice('all')
    setActionType('')
    setActionCode('')
    setSegmentFilter('')
    setPerPage(25)
    setPage(1)
  }

  const pagination = data?.pagination
  const selectedOffice = data?.offices.find((item) => item.kode_kantor === office)
  const selectedKorwil = data?.korwils.find((item) => item.key === korwil)
  const scopeLabel = selectedOffice
    ? `${selectedOffice.kode_kantor} · ${selectedOffice.nama_kantor}`
    : selectedKorwil ? selectedKorwil.label : data?.scope.label || 'Cakupan mengikuti akses akun'
  const recapReturnTo = `/collection/kredit/kunjungan?${paramsKey}`
  return <div className="page-stack ph-visit-recap-page credit-visit-recap-page">
    <div className="ph-visit-recap-summary">
      <SummaryMetric label="Kunjungan" value={data ? countFormatter.format(data.summary.visit_count) : '—'} icon={<MapPin size={15} />} />
      <SummaryMetric label="Debitur dikunjungi" value={data ? countFormatter.format(data.summary.debtor_count) : '—'} icon={<UserRound size={15} />} />
      <SummaryMetric label="Petugas" value={data ? countFormatter.format(data.summary.employee_count) : '—'} icon={<UserRound size={15} />} />
    </div>

    <Card className="panel-card ph-visit-recap-card">
      <CardContent className="ph-visit-recap-content" aria-busy={state === 'loading'}>
        <div className="ph-visit-recap-toolbar">
          <Badge variant="outline" className="ph-recap-scope">{scopeLabel}</Badge>
          <div className="collection-toolbar-actions">
            <CollectionSearchPopover value={search} onChange={(value) => { setSearch(value); setPage(1) }} label="Cari kunjungan kredit" placeholder="Rekening, kantor, AO, atau hasil" />
            <CollectionFiltersPopover
              korwils={data?.korwils || []}
              offices={data?.offices || []}
              korwilValue={korwil}
              officeValue={office}
              panelClassName="ph-visit-filter-panel"
              additionalActiveCount={Number(closingDate !== defaultClosingDate()) + Number(actualDate !== today) + Number(actionType !== '') + Number(actionCode !== '') + Number(segmentFilter !== '') + Number(perPage !== 25)}
              onKorwilChange={(value) => { setKorwil(value); setPage(1) }}
              onOfficeChange={(value) => { setOffice(value); setPage(1) }}
              onResetAdditional={resetFilters}
            >
              <div className="collection-filter-extra-grid">
                <label className="ph-created-filter"><span>Closing</span><Input type="month" value={closingDate.slice(0, 7)} max={previousMonth(actualDate)} aria-label="Bulan closing" onChange={(event) => { setClosingDate(monthEndDate(`${event.target.value}-01`)); setPage(1) }} /></label>
                <label className="ph-created-filter"><span>Harian / actual</span><Input type="date" value={actualDate} min={closingDate} max={today} aria-label="Tanggal harian" onChange={(event) => { setActualDate(event.target.value); setPage(1) }} /></label>
                <div className="collection-office-filter-field"><Label htmlFor="credit-visit-segment">Status kredit</Label><FilterMenuSelect id="credit-visit-segment" ariaLabel="Filter status kredit" value={segmentFilter || 'all'} onValueChange={(value) => { setSegmentFilter(value === 'all' ? '' : value); setPage(1) }} options={[{ value: 'all', label: 'Semua status' }, ...((data?.allowed_segments?.length ? data.allowed_segments : ['SC', 'FE', 'BE']) as Array<'SC' | 'FE' | 'BE'>).map((line) => ({ value: line, label: line === 'SC' ? 'SC · 0–30 hari' : line === 'FE' ? 'FE · >30 hari' : 'BE · 180+ hari' }))]} /></div>
                <div className="collection-office-filter-field"><Label htmlFor="credit-visit-action">Jenis tindakan</Label><FilterMenuSelect id="credit-visit-action" ariaLabel="Filter jenis tindakan" value={actionType || 'all'} onValueChange={(value) => { setActionType(value === 'all' ? '' : value); setPage(1) }} options={[{ value: 'all', label: 'Semua jenis' }, { value: 'KUNJUNGAN', label: 'Kunjungan' }, { value: 'TELEPON', label: 'Telepon' }]} /></div>
                <div className="collection-office-filter-field"><Label htmlFor="credit-visit-action-code">Hasil kunjungan</Label><FilterMenuSelect id="credit-visit-action-code" ariaLabel="Filter hasil kunjungan" value={actionCode || 'all'} onValueChange={(value) => { setActionCode(value === 'all' ? '' : value); setPage(1) }} options={[{ value: 'all', label: 'Semua hasil' }, ...actionCatalog.map((action) => ({ value: action.kode_tindakan, label: `${action.kode_tindakan} · ${action.nama_tindakan}` }))]} /></div>
                <div className="collection-office-filter-field"><Label htmlFor="credit-visit-page-size">Jumlah baris</Label><FilterMenuSelect id="credit-visit-page-size" ariaLabel="Jumlah baris per halaman" value={String(perPage)} onValueChange={(value) => { setPerPage(Number(value)); setPage(1) }} options={[{ value: '25', label: '25 baris' }, { value: '50', label: '50 baris' }, { value: '100', label: '100 baris' }]} /></div>
              </div>
            </CollectionFiltersPopover>
          </div>
        </div>

        {state === 'loading' && <div className="ph-page-state" role="status"><span className="ph-loading-pulse" /><span>Memuat kunjungan kredit…</span></div>}
        {state !== 'loading' && state !== 'ready' && <RequestState title={stateTitle(state)} message={errorMessage} />}
        {state === 'ready' && data && data.items.length > 0 && <>
          <div className="ph-visit-table-wrap"><table className="ph-visit-table"><thead><tr><th>Waktu</th><th>Debitur / rekening</th><th>Status kredit</th><th>Hasil kunjungan</th><th>Lokasi</th><th>Janji bayar terakhir</th><th>Amount collect</th><th>Baki debet actual</th><th>Kantor / AO</th><th>Petugas</th><th /></tr></thead><tbody>{data.items.map((visit) => <tr key={visit.id}>
            <td>{formatDateTime(visit.created_at)}</td>
            <td><Link to={visitHref(visit.id, recapReturnTo)} className="ph-visit-debtor-link"><strong>{visit.debtor_name || 'Nama tidak tersedia'}</strong><small>{visit.account} · {visit.branch_code} {visit.branch_name || ''}</small><small className="ph-visit-secondary">{visit.address || 'Alamat belum tersedia'}</small></Link></td>
            <td><Badge variant="outline">{visit.segment || '—'}</Badge></td>
            <td><Badge variant="secondary">{visit.action_code || '—'}</Badge><small className="ph-visit-secondary">{visit.action_type || '—'}</small></td>
            <td>{visit.location || '—'}<small className="ph-visit-secondary">Ditemui: {visit.person_met || '—'}</small></td>
            <td>{formatCurrency(visit.latest_promise_amount)}{visit.latest_promise_date && <small>{formatDate(visit.latest_promise_date)}</small>}</td>
            <td>{formatCurrency(visit.amount_collect)}</td>
            <td><strong>{formatCurrency(visit.baki_debet_actual)}</strong></td>
            <td>{visit.branch_name || visit.branch_code || '—'}<small className="ph-visit-secondary">AO {visit.ao_code || '—'}</small></td>
            <td>{visit.author_name || 'Petugas'}</td>
            <td><Button asChild variant="ghost" size="icon-sm" aria-label={`Detail kunjungan ${visit.account}`}><Link to={visitHref(visit.id, recapReturnTo)}><ArrowRight size={15} /></Link></Button></td>
          </tr>)}</tbody></table></div>
          <div className="ph-visit-mobile-list">{data.items.map((visit) => <Link to={visitHref(visit.id, recapReturnTo)} className="ph-visit-mobile-card" key={visit.id}><div><strong>{visit.debtor_name || 'Nama tidak tersedia'}</strong><span>{visit.account} · Kantor {visit.branch_code || '—'}</span></div><div className="ph-visit-mobile-badges"><Badge variant="outline">{visit.segment || '—'}</Badge><Badge variant="secondary">{visit.action_code || 'Kunjungan'}</Badge></div><small>{formatDateTime(visit.created_at)} · {visit.action_type || '—'} · {visit.location || 'Lokasi tidak tersedia'}</small><small>Petugas: {visit.author_name || 'Petugas'}</small><span className="ph-visit-mobile-note">{visit.address || 'Alamat belum tersedia'}</span><div className="ph-visit-mobile-values"><span>Janji terakhir<strong>{formatCurrency(visit.latest_promise_amount)}</strong></span><span>Amount collect<strong>{formatCurrency(visit.amount_collect)}</strong></span><span>Baki debet<strong>{formatCurrency(visit.baki_debet_actual)}</strong></span></div></Link>)}</div>
          <VisitPagination page={pagination?.page || page} totalPages={pagination?.total_pages || 1} total={pagination?.total_rows || 0} onPageChange={setPage} />
        </>}
        {state === 'ready' && data && data.items.length === 0 && <div className="ph-visit-empty"><Search size={19} /><strong>{pagination?.total_rows ? 'Tidak ada kunjungan yang cocok' : 'Belum ada catatan kunjungan kredit'}</strong><p>{pagination?.total_rows ? 'Ubah pencarian atau pilihan filter.' : 'Kunjungan kredit yang disimpan akan tampil di sini.'}</p></div>}
      </CardContent>
    </Card>
  </div>
}

export function CollectionCreditVisitDetailPage() {
  const { visitId = '' } = useParams()
  const [searchParams] = useSearchParams()
  const requestedReturnTo = searchParams.get('return_to') || ''
  const returnTo = requestedReturnTo.startsWith('/collection/') && !requestedReturnTo.startsWith('//') ? requestedReturnTo : '/collection/kredit/kunjungan'
  const basePath = (appContext?.basePath || '').replace(/\/$/, '')
  const [visit, setVisit] = useState<CreditVisit | null>(null)
  const [state, setState] = useState<RequestState>('loading')
  const [errorMessage, setErrorMessage] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    setState('loading')
    loadCreditVisit(basePath, visitId, controller.signal)
      .then((result) => { setVisit(result); setState('ready') })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === 'AbortError') return
        const mapped = mapError(error)
        setState(mapped.state)
        setErrorMessage(mapped.message)
      })
    return () => controller.abort()
  }, [basePath, visitId])

  if (state === 'loading') return <div className="ph-page-state" role="status"><span className="ph-loading-pulse" /><span>Memuat detail kunjungan…</span></div>
  if (state !== 'ready' || !visit) return <div className="page-stack"><RequestState title={stateTitle(state)} message={errorMessage} /><Button asChild variant="outline"><Link to={returnTo}><ArrowLeft size={15} /> Kembali ke daftar kunjungan</Link></Button></div>

  return <div className="page-stack">
    <div className="breadcrumbs"><Link to={returnTo}>Riwayat kunjungan</Link><ChevronRight size={14} /><span>Detail kunjungan</span></div>
    <PageHeader className="history-intro ph-detail-intro" eyebrow={<div className="overline">Hasil kunjungan kredit · {visit.id}</div>} title={visit.action_code || visit.action_type || 'Catatan kunjungan'} description={<>{visit.debtor_name || 'Nama tidak tersedia'} <i>·</i> {visit.account}</>} actions={<Button asChild variant="outline"><Link to={returnTo}><ArrowLeft size={15} /> Riwayat kunjungan</Link></Button>} />
    <div className="ph-visit-detail-meta"><span><CalendarClock size={15} /> {formatDateTime(visit.created_at)}</span><Badge variant="outline">Collection Kredit</Badge>{visit.action_code && <Badge variant="secondary">{visit.action_code}</Badge>}</div>
    <div className="ph-visit-detail-grid">
      <Card className="panel-card ph-visit-detail-card"><CardHeader className="panel-heading"><div><CardTitle>Hasil kunjungan</CardTitle><CardDescription>Ringkasan tindakan dan tindak lanjut.</CardDescription></div></CardHeader><CardContent className="ph-visit-fields">
        <VisitField label="Jenis tindakan" value={visit.action_type} /><VisitField label="Kode tindakan" value={visit.action_code} /><VisitField label="Lokasi tindakan" value={visit.location} /><VisitField label="Orang ditemui" value={visit.person_met} /><VisitField label="Nominal janji bayar" value={formatCurrency(visit.promise_amount)} /><VisitField label="Tanggal janji bayar" value={formatDate(visit.promise_date)} />
        <div className="ph-visit-note"><span>Keterangan</span><p>{visit.note || 'Tidak ada keterangan.'}</p></div><div className="ph-visit-author"><span className="visit-author-avatar">{(visit.author_name || 'P').slice(0, 1).toUpperCase()}</span><span>Dicatat oleh <strong>{visit.author_name || 'Petugas'}</strong></span></div>
      </CardContent></Card>
      <div className="ph-visit-detail-aside">
        <Card className="panel-card"><CardHeader className="panel-heading"><div><CardTitle>Lokasi dan foto</CardTitle><CardDescription>Lokasi dan lampiran hasil kunjungan.</CardDescription></div><MapPin size={17} className="panel-icon" /></CardHeader><CardContent>
          {visit.latitude !== null && visit.longitude !== null ? <div className="ph-visit-coordinate"><MapPin size={15} /><span>{visit.latitude}, {visit.longitude}</span></div> : <div className="ph-visit-placeholder"><MapPin size={16} /><span>Koordinat tidak dicatat.</span></div>}
          {visit.geo_address && <p className="credit-visit-address">{visit.geo_address}</p>}
{visit.has_photo && visit.photo_path ? <img className="ph-visit-photo-image" src={`${basePath}/index.php?url=api/index&${new URLSearchParams({ action: 'file_upload', path: visit.photo_path }).toString()}`} alt={`Foto kunjungan ${visit.account}`} loading="lazy" /> : <div className="ph-visit-placeholder"><span>Foto tidak dilampirkan.</span></div>}
        </CardContent></Card>
        <Card className="panel-card ph-visit-debtor-card"><CardContent><div><span>Rekening terkait</span><strong>{visit.debtor_name || 'Nama tidak tersedia'}</strong><small>{visit.account} · Kantor {visit.branch_code || '—'} {visit.branch_name || ''}</small><small>{visit.address || 'Alamat belum tersedia'}</small></div></CardContent></Card>
      </div>
    </div>
  </div>
}

function stateTitle(state: RequestState) {
  if (state === 'unauthorized') return 'Sesi login berakhir'
  if (state === 'forbidden') return 'Akses kunjungan ditolak'
  if (state === 'not-found') return 'Catatan kunjungan tidak ditemukan'
  if (state === 'unavailable') return 'Data kunjungan belum tersedia'
  return 'Rekap kunjungan gagal dimuat'
}

function RequestState({ title, message }: { title: string; message: string }) {
  return <Card className="ph-request-card"><CardContent className="ph-request-state"><Search size={20} /><strong>{title}</strong><p>{message}</p></CardContent></Card>
}

function SummaryMetric({ label, value, icon }: { label: string; value: string; icon: ReactNode }) {
  return <Card className="summary-mini"><CardContent><span className="summary-mini-icon">{icon}</span><span className="summary-mini-label">{label}</span><strong>{value}</strong></CardContent></Card>
}

function VisitField({ label, value }: { label: string; value: string | null | undefined }) {
  return <div className="ph-visit-field"><span>{label}</span><strong>{value || '—'}</strong></div>
}

function VisitPagination({ page, totalPages, total, onPageChange }: { page: number; totalPages: number; total: number; onPageChange: (page: number) => void }) {
  return <div className="ph-visit-pagination"><span>Halaman {page} dari {totalPages} · {countFormatter.format(total)} kunjungan</span><div><Button variant="outline" size="sm" disabled={page <= 1} onClick={() => onPageChange(page - 1)}><ChevronLeft size={15} /> Sebelumnya</Button><Button variant="outline" size="sm" disabled={page >= totalPages} onClick={() => onPageChange(page + 1)}>Berikutnya <ChevronRight size={15} /></Button></div></div>
}
