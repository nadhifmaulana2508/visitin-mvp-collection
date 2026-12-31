import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import type { ColumnDef } from '@tanstack/react-table'
import { ArrowLeft, ArrowRight, CalendarDays, ChevronDown, ChevronRight, ChevronUp, CircleAlert, Clock3, MapPin, Plus, Search, ShieldCheck, Wallet } from 'lucide-react'
import { VisitinTable, type DataTableFilterShortcutItem } from '@/components/data-table'
import { FilterMenuSelect } from '@/components/filter-menu-select'
import { PageHeader } from '@/components/page-header'
import { VisitinKpis } from '@/components/visitin-kpis'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { appContext } from '@/lib/app-context'
import { loadCreditVisitHistory, type CreditVisit } from '@/lib/collection-credit-visit-api'
import { CollectionSegmentApiError, loadCollectionSegment, loadCollectionSegmentDetail, type CollectionAccount, type CollectionSegment, type CollectionSegmentListResponse } from '@/lib/collection-segment-api'

type LoadState = 'loading' | 'ready' | 'error' | 'forbidden' | 'unauthorized' | 'unavailable' | 'not-found'

const countFormatter = new Intl.NumberFormat('id-ID')
const segmentInfo: Record<CollectionSegment, { label: string; title: string; code: string }> = {
  BE: { label: 'BE · 180+ hari', title: 'Collection BE', code: 'BE' },
  FE: { label: 'FE · >30 hari', title: 'Collection FE', code: 'FE' },
  SC: { label: 'SC · 0–30 hari', title: 'Collection SC', code: 'SC' },
}

function segmentValue(value: string | undefined): CollectionSegment | null {
  return value === 'BE' || value === 'FE' || value === 'SC' ? value : null
}

function localDate(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

function yesterday() {
  const date = new Date()
  date.setDate(date.getDate() - 1)
  return localDate(date)
}

function defaultClosingDate() {
  const actual = new Date(`${yesterday()}T00:00:00`)
  return localDate(new Date(actual.getFullYear(), actual.getMonth(), 0))
}

function endOfMonth(month: string) {
  const [year, monthNumber] = month.split('-').map(Number)
  if (!year || !monthNumber) return defaultClosingDate()
  return localDate(new Date(year, monthNumber, 0))
}

function formatDate(value: string | null | undefined) {
  if (!value) return 'Tidak tersedia'
  const parts = value.slice(0, 10).split('-').map(Number)
  if (parts.length !== 3 || parts.some((part) => !part)) return value
  return new Intl.DateTimeFormat('id-ID', { day: '2-digit', month: 'short', year: 'numeric' }).format(new Date(parts[0], parts[1] - 1, parts[2]))
}

function formatDateTime(value: string) {
  const date = new Date(value.replace(' ', 'T'))
  return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short' }).format(date)
}

function formatCurrency(value: number | string | null | undefined) {
  if (value === null || value === undefined || value === '') return 'Data tidak tersedia'
  const amount = String(value).trim()
  if (!/^-?\d+(?:\.\d+)?$/.test(amount)) return 'Data tidak tersedia'
  const negative = amount.startsWith('-')
  const unsigned = negative ? amount.slice(1) : amount
  const [integer, decimal] = unsigned.split('.')
  const roundedInteger = decimal && Number(decimal[0]) >= 5 ? (BigInt(integer) + 1n).toString() : BigInt(integer).toString()
  const grouped = roundedInteger.replace(/\B(?=(\d{3})+(?!\d))/g, '.')
  const isNegative = negative && roundedInteger !== '0'
  return `Rp ${isNegative ? '-' : ''}${grouped}`
}

function displayValue(value: unknown) {
  if (value === null || value === undefined || value === '') return 'Data tidak tersedia'
  if (typeof value === 'boolean') return value ? 'Ya' : 'Tidak'
  return String(value)
}

function paymentBadge(status: string | null | undefined) {
  if (status === 'SUDAH_BAYAR') return <Badge variant="secondary">Sudah bayar</Badge>
  if (status === 'BELUM_BAYAR') return <Badge variant="outline">Belum bayar</Badge>
  return <Badge variant="outline">Status tidak tersedia</Badge>
}

function accountHref(segment: CollectionSegment, item: CollectionAccount, query: URLSearchParams) {
  if (!item.kode_kantor || !item.no_rekening) return null
  const detailQuery = new URLSearchParams(query)
  if (!detailQuery.has('closing_date')) detailQuery.set('closing_date', defaultClosingDate())
  if (!detailQuery.has('actual_date')) detailQuery.set('actual_date', yesterday())
  detailQuery.set('hitung_berdasarkan', 'baki_debet')
  return `/kredit/${segment.toLowerCase()}/${encodeURIComponent(item.kode_kantor)}/${encodeURIComponent(item.no_rekening)}?${detailQuery.toString()}`
}

export function CollectionSegmentListPage() {
  const { lineId = '' } = useParams()
  const segment = segmentValue(lineId.toUpperCase())
  const basePath = (appContext?.basePath || '').replace(/\/$/, '')
  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [closingMonth, setClosingMonth] = useState(() => defaultClosingDate().slice(0, 7))
  const [actualDate, setActualDate] = useState(yesterday)
  const basis = 'baki_debet'
  const [paymentStatus, setPaymentStatus] = useState('semua')
  const [office, setOffice] = useState('')
  const [ao, setAo] = useState('')
  const [page, setPage] = useState(1)
  const [limit, setLimit] = useState(25)
  const [summaryOpen, setSummaryOpen] = useState(false)
  const closingDate = endOfMonth(closingMonth)

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search.trim()), 250)
    return () => window.clearTimeout(timer)
  }, [search])

  const paramsKey = useMemo(() => {
    const params = new URLSearchParams({
      closing_date: closingDate,
      actual_date: actualDate,
      hitung_berdasarkan: basis,
      status_pembayaran: paymentStatus,
      page: String(page),
      limit: String(limit),
    })
    if (debouncedSearch) params.set('search', debouncedSearch)
    if (office.trim()) params.set('kode_kantor', office.trim())
    if (ao.trim()) params.set('kode_ao', ao.trim())
    return params.toString()
  }, [closingDate, actualDate, basis, paymentStatus, page, limit, debouncedSearch, office, ao])

  const segmentQuery = useQuery({
    queryKey: ['collection', 'segment-list', basePath, segment, paramsKey],
    queryFn: ({ signal }) => loadCollectionSegment(basePath, segment!, new URLSearchParams(paramsKey), signal),
    enabled: Boolean(segment),
    placeholderData: keepPreviousData,
  })
  const data: CollectionSegmentListResponse | null = segmentQuery.data ?? null
  const listError = segmentQuery.error
  const listErrorStatus = listError instanceof CollectionSegmentApiError ? listError.status : undefined
  const state: LoadState = data ? 'ready'
    : segmentQuery.isPending ? 'loading'
      : listErrorStatus === 401 ? 'unauthorized'
        : listErrorStatus === 403 ? 'forbidden'
          : listErrorStatus === 404 ? 'not-found'
            : listErrorStatus === 503 ? 'unavailable' : 'error'
  const errorMessage = listError instanceof Error ? listError.message : 'Data Collection gagal dimuat.'

  function resetFilters() {
    setSearch('')
    setClosingMonth(defaultClosingDate().slice(0, 7))
    setActualDate(yesterday())
    setPaymentStatus('semua')
    setOffice('')
    setAo('')
    setLimit(25)
    setPage(1)
  }

  if (!segment) return <SegmentState title="Segment tidak dikenal" message="Pilih BE, FE, atau SC dari menu Collection." />
  const config = segmentInfo[segment]
  const pagination = data?.pagination
  const summary = data?.summary
  const listQuery = new URLSearchParams(paramsKey)
  const missingValues = Object.entries(summary || {}).filter(([key, value]) => key.endsWith('_missing_count') && value !== null && value !== undefined && Number(value) > 0)
  const scopeLabel = data?.scope?.region_name || [data?.scope?.type, data?.scope?.group_code].filter(Boolean).join(' · ') || 'Cakupan mengikuti akses akun'
  const columns = useMemo<ColumnDef<CollectionAccount, any>[]>(() => [
    {
      id: 'customer', header: 'Debitur / rekening', accessorFn: (item) => item.nama_nasabah || '',
      cell: ({ row }) => {
        const item = row.original
        const href = segment ? accountHref(segment, item, listQuery) : null
        const content = <><strong>{item.nama_nasabah || 'Nama tidak tersedia'}</strong><small>{displayValue(item.no_rekening)}</small></>
        return href ? <Link to={href} className="ph-visit-debtor-link">{content}</Link> : <span className="ph-visit-debtor-link">{content}</span>
      },
      meta: { mobileRole: 'title' },
    },
    {
      id: 'office', header: 'Kantor / AO', accessorFn: (item) => item.nama_kantor || item.kode_kantor || '',
      cell: ({ row }) => <span>{row.original.nama_kantor || row.original.kode_kantor || 'Kantor tidak tersedia'}<small>{row.original.nama_ao || row.original.kode_ao || 'AO tidak tersedia'}</small></span>,
      meta: { mobileRole: 'detail' },
    },
    { id: 'dpd_closing', header: 'DPD closing', accessorFn: (item) => Number(item.hari_menunggak_closing ?? -1), cell: ({ row }) => <>{displayValue(row.original.hari_menunggak_closing)}{row.original.hari_menunggak_closing !== null && ' hari'}</>, meta: { mobileRole: 'detail' } },
    { id: 'dpd_actual', header: 'DPD actual', accessorFn: (item) => Number(item.hari_menunggak_actual ?? -1), cell: ({ row }) => <>{displayValue(row.original.hari_menunggak_actual)}{row.original.hari_menunggak_actual !== null && ' hari'}</>, meta: { mobileRole: 'detail' } },
    { id: 'nominal_closing', header: 'Nominal closing', accessorFn: (item) => Number(item.nominal_closing ?? 0), cell: ({ row }) => formatCurrency(row.original.nominal_closing), meta: { mobileRole: 'detail' } },
    { id: 'nominal_actual', header: 'Nominal actual', accessorFn: (item) => Number(item.nominal_actual ?? 0), cell: ({ row }) => <strong>{formatCurrency(row.original.nominal_actual)}</strong>, meta: { mobileRole: 'detail' } },
    { id: 'selisih', header: 'Selisih', accessorFn: (item) => Number(item.selisih_nominal ?? 0), cell: ({ row }) => formatCurrency(row.original.selisih_nominal), meta: { mobileRole: 'detail' } },
    { id: 'payment_status', header: 'Status bayar', accessorFn: (item) => item.status_pembayaran || '', cell: ({ row }) => paymentBadge(row.original.status_pembayaran), meta: { mobileRole: 'detail' } },
    {
      id: 'actions', header: 'Aksi', accessorFn: () => '', enableSorting: false,
      cell: ({ row }) => {
        const item = row.original
        const href = segment ? accountHref(segment, item, listQuery) : null
        return href ? <Button asChild variant="outline" size="icon" aria-label={`Buka detail ${item.nama_nasabah || item.no_rekening}`}><Link to={href}><ArrowRight size={15} /></Link></Button> : null
      },
      meta: { mobileRole: 'actions' },
    },
  ], [segment, paramsKey])
  const activeFilterCount = Number(closingMonth !== defaultClosingDate().slice(0, 7))
    + Number(actualDate !== yesterday())
    + Number(paymentStatus !== 'semua')
    + Number(office !== '')
    + Number(ao !== '')
    + Number(limit !== 25)
  const collectionFilterItems: DataTableFilterShortcutItem[] = [{
    id: 'collection-filters',
    label: 'Filter collection',
    active: activeFilterCount > 0,
    content: <div className="collection-filter-extra-grid">
      <div className="collection-office-filter-field"><Label htmlFor="collection-payment-status">Status pembayaran</Label><FilterMenuSelect id="collection-payment-status" ariaLabel="Status pembayaran" value={paymentStatus} onValueChange={(value) => { setPaymentStatus(value); setPage(1) }} options={[{ value: 'semua', label: 'Semua status' }, { value: 'sudah_bayar', label: 'Sudah bayar' }, { value: 'belum_bayar', label: 'Belum bayar' }]} /></div>
      <label className="ph-created-filter"><span>Kode kantor</span><Input value={office} maxLength={10} inputMode="numeric" aria-label="Kode kantor" placeholder="Semua kantor" onChange={(event) => { setOffice(event.target.value.replace(/\D/g, '')); setPage(1) }} /></label>
      <label className="ph-created-filter"><span>Kode AO</span><Input value={ao} maxLength={50} aria-label="Kode AO" placeholder="Semua AO" onChange={(event) => { setAo(event.target.value); setPage(1) }} /></label>
      <div className="collection-office-filter-field"><Label htmlFor="collection-limit">Jumlah baris</Label><FilterMenuSelect id="collection-limit" ariaLabel="Jumlah baris" value={String(limit)} onValueChange={(value) => { setLimit(Number(value)); setPage(1) }} options={[{ value: '25', label: '25 baris' }, { value: '50', label: '50 baris' }, { value: '100', label: '100 baris' }]} /></div>
    </div>,
  }]

  return <div className="page-stack ph-list-page collection-segment-page credit-workflow-page">
    <PageHeader
      className="credit-workflow-header"
      title={config.title}
      description={`Pantau rekening ${segment} dan tindak lanjut collection sesuai cakupan akses Anda.`}
    />
    <VisitinKpis
      ariaLabel={`Ringkasan Collection ${segment}`}
      items={[
        { label: 'Total rekening', value: summary ? formatCount(summary.total_noa) : '—', icon: <MapPin size={17} />, accent: 'blue' },
        { label: 'Baki debet closing', value: summary ? formatCurrency(summary.total_nominal_closing) : '—', icon: <Wallet size={17} />, accent: 'violet' },
        { label: 'Baki debet actual', value: summary ? formatCurrency(summary.total_nominal_actual) : '—', icon: <Wallet size={17} />, accent: 'teal' },
      ]}
    />
    <Card className="collection-list-card ph-list-card">
      <CardHeader className="ph-list-header">
        <div className="ph-list-context">
          <span className="ph-list-snapshot">{config.label}</span>
          <span className="ph-list-scope" role="status"><ShieldCheck size={13} />{scopeLabel}</span>
          <span className="ph-list-snapshot">Closing · {formatDate(data?.closing_date || closingDate)}</span>
          <span className="ph-list-snapshot">Actual · {formatDate(data?.actual_date || actualDate)}</span>
          <span className="ph-list-snapshot">Kewajiban · {formatDate(data?.kewajiban_snapshot_date)}</span>
          <Button type="button" variant={summaryOpen ? 'secondary' : 'outline'} size="sm" className="collection-summary-toggle" aria-expanded={summaryOpen} aria-controls="collection-segment-summary" title={summaryOpen ? 'Sembunyikan ringkasan' : 'Tampilkan ringkasan'} onClick={() => setSummaryOpen((open) => !open)}>
            <span>Ringkasan</span>{summaryOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </Button>
        </div>
        <div className="collection-segment-summary" hidden={!summaryOpen}>
          <SummaryMetric label="Total rekening" value={summary ? formatCount(summary.total_noa) : '—'} icon={<MapPin size={15} />} />
          <SummaryMetric label="Nominal closing" value={summary ? formatCurrency(summary.total_nominal_closing) : '—'} icon={<Wallet size={15} />} />
          <SummaryMetric label="Baki debet actual" value={summary ? formatCurrency(summary.total_nominal_actual) : '—'} icon={<Wallet size={15} />} />
          <SummaryMetric label="Selisih nominal" value={summary ? formatCurrency(summary.selisih_nominal) : '—'} icon={<Wallet size={15} />} />
          <SummaryMetric label="Total transaksi" value={summary ? formatCurrency(summary.total_transaksi_kredit) : '—'} icon={<CalendarDays size={15} />} />
          <SummaryMetric label="Kewajiban pokok" value={summary ? formatCurrency(summary.total_kewajiban_angsuran_pokok) : '—'} icon={<CalendarDays size={15} />} />
          <SummaryMetric label="Kewajiban bunga" value={summary ? formatCurrency(summary.total_kewajiban_angsuran_bunga) : '—'} icon={<CalendarDays size={15} />} />
        </div>
      </CardHeader>
      <CardContent className="list-card-content ph-list-content" aria-busy={state === 'loading'}>
        {state !== 'loading' && state !== 'ready' && <SegmentState title={stateTitle(state)} message={errorMessage} />}
        {state === 'ready' && missingValues.length > 0 && <div className="ph-amount-call-notice" role="status">Sebagian nilai sumber tidak tersedia: {missingValues.map(([key, value]) => `${key.replace('_missing_count', '')} (${displayValue(value)})`).join(' · ')}. Nilai tersebut tidak dihitung sebagai saldo nol.</div>}
        {(state === 'loading' || state === 'ready') && <VisitinTable
          columns={columns}
          data={state === 'ready' ? data?.items ?? [] : []}
          ariaLabel={`Daftar rekening ${segment}`}
          className="collection-segment-visit-table"
          variant="standard"
          enableSorting
          headerIcons={{ customer: MapPin, office: ShieldCheck, dpd_closing: CalendarDays, dpd_actual: CalendarDays, nominal_closing: Wallet, nominal_actual: Wallet, selisih: Wallet, payment_status: CircleAlert, actions: ArrowRight }}
          pagination={pagination ? {
            pageIndex: Math.max(0, (pagination.page || page) - 1),
            pageSize: limit,
            pageCount: Math.max(1, pagination.total_pages || 1),
            totalRows: pagination.total || 0,
            label: `Halaman ${pagination.page || page} dari ${pagination.total_pages || 1} · ${countFormatter.format(pagination.total || 0)} rekening`,
            pageSizeOptions: [25, 50, 100],
            statusText: segmentQuery.isFetching ? 'Memperbarui data' : 'Data dari server',
            onPageChange: (nextPage) => setPage(nextPage + 1),
            onPageSizeChange: (nextLimit) => { setLimit(nextLimit); setPage(1) },
          } : undefined}
          toolbar={<div className="credit-search"><Search size={16} /><Input value={search} onChange={(event) => { setSearch(event.target.value); setPage(1) }} placeholder="Cari nama, rekening, kantor, atau AO…" aria-label={`Cari data ${segment}`} /></div>}
          toolbarAfterDate={<div className="collection-snapshot-toolbar" aria-label="Tanggal snapshot collection">
            <label><span>Closing</span><Input type="month" value={closingMonth} aria-label="Bulan closing" onChange={(event) => { const nextMonth = event.target.value || defaultClosingDate().slice(0, 7); const nextClosing = endOfMonth(nextMonth); setClosingMonth(nextMonth); setActualDate((current) => current < nextClosing ? nextClosing : current); setPage(1) }} /></label>
            <label><span>Actual</span><Input type="date" value={actualDate} min={closingDate} aria-label="Tanggal actual" onChange={(event) => { setActualDate(event.target.value); setPage(1) }} /></label>
          </div>}
          filterShortcutItems={collectionFilterItems}
          externalFilterActive
          onResetExternalFilters={resetFilters}
          emptyContent={state === 'loading'
            ? <span className="credit-table-empty-loading">Memuat daftar {segment}…</span>
            : <div className="credit-table-empty-content"><strong>Tidak ada rekening {segment} untuk filter ini</strong><span>Ubah tanggal closing, tanggal actual, atau filter pencarian.</span></div>}
        />}
      </CardContent>
    </Card>
  </div>
}

export function CollectionSegmentDetailPage() {
  const { lineId = '', kodeKantor = '', noRekening = '' } = useParams()
  const [searchParams] = useSearchParams()
  const segment = segmentValue(lineId.toUpperCase())
  const basePath = (appContext?.basePath || '').replace(/\/$/, '')
  const closingDate = searchParams.get('closing_date') || defaultClosingDate()
  const actualDate = searchParams.get('actual_date') || yesterday()
  const basis = 'baki_debet'
  const [item, setItem] = useState<CollectionAccount | null>(null)
  const [scope, setScope] = useState<string>('')
  const [obligationSnapshotDate, setObligationSnapshotDate] = useState<string | null>(null)
  const [recentVisits, setRecentVisits] = useState<CreditVisit[]>([])
  const [recentVisitCount, setRecentVisitCount] = useState(0)
  const [visitHistoryError, setVisitHistoryError] = useState('')
  const [state, setState] = useState<LoadState>('loading')
  const [errorMessage, setErrorMessage] = useState('')
  const backParams = new URLSearchParams(searchParams)
  backParams.set('closing_date', closingDate)
  backParams.set('actual_date', actualDate)
  backParams.set('hitung_berdasarkan', basis)
  const backQuery = backParams.toString()

  useEffect(() => {
    if (!segment) return
    const controller = new AbortController()
    setState('loading')
    loadCollectionSegmentDetail(basePath, segment, kodeKantor, noRekening, new URLSearchParams({ closing_date: closingDate, actual_date: actualDate, hitung_berdasarkan: basis }), controller.signal)
      .then((result) => {
        setItem(result.item)
        setScope(result.scope?.region_name || result.scope?.type || '')
        setObligationSnapshotDate(result.kewajiban_snapshot_date)
        setState('ready')
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === 'AbortError') return
        const status = error instanceof CollectionSegmentApiError ? error.status : undefined
        setState(status === 401 ? 'unauthorized' : status === 403 ? 'forbidden' : status === 404 ? 'not-found' : status === 503 ? 'unavailable' : 'error')
        setErrorMessage(error instanceof Error ? error.message : 'Detail rekening gagal dimuat.')
      })
    return () => controller.abort()
  }, [basePath, segment, kodeKantor, noRekening, closingDate, actualDate, basis])

  useEffect(() => {
    if (!segment) return
    const controller = new AbortController()
    setRecentVisits([])
    setRecentVisitCount(0)
    setVisitHistoryError('')
    loadCreditVisitHistory(basePath, {
      segment,
      kode_kantor: kodeKantor,
      no_rekening: noRekening,
      closing_date: closingDate,
      actual_date: actualDate,
      page: 1,
      per_page: 5,
    }, controller.signal)
      .then((result) => {
        setRecentVisits(result.items)
        setRecentVisitCount(result.pagination.total_rows)
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === 'AbortError') return
        setVisitHistoryError(error instanceof Error ? error.message : 'Riwayat kunjungan gagal dimuat.')
      })
    return () => controller.abort()
  }, [basePath, segment, kodeKantor, noRekening, closingDate, actualDate])

  if (!segment) return <SegmentState title="Segment tidak dikenal" message="Segment rekening tidak ditemukan." />
  const listHref = `/kredit/${segment.toLowerCase()}?${backQuery}`
  const accountPath = `/kredit/${segment.toLowerCase()}/${encodeURIComponent(kodeKantor)}/${encodeURIComponent(noRekening)}`
  const historyHref = `${accountPath}/riwayat?${backQuery}`
  const createVisitHref = `${accountPath}/kunjungan/new?${backQuery}`
  if (state === 'loading') return <div className="ph-page-state" role="status"><span className="ph-loading-pulse" /><span>Memuat detail rekening…</span></div>
  if (state !== 'ready' || !item) return <div className="page-stack"><SegmentState title={stateTitle(state)} message={errorMessage} /><Button asChild variant="outline"><Link to={listHref}><ArrowLeft size={15} /> Kembali ke daftar {segment}</Link></Button></div>

  return <div className="page-stack">
    <div className="breadcrumbs"><Link to={listHref}>{segmentInfo[segment].label}</Link><ChevronRight size={14} /><span>Detail rekening</span></div>
    <PageHeader className="history-intro ph-detail-intro" eyebrow={<div className="overline">Detail rekening · {segment}</div>} title={item.nama_nasabah || 'Nama tidak tersedia'} description={<>{item.no_rekening || noRekening} <i>·</i> {item.nama_kantor || `Kantor ${item.kode_kantor || kodeKantor}`}</>} actions={<div className="ph-detail-actions"><Button asChild variant="outline"><Link to={listHref}><ArrowLeft size={15} /> Daftar {segment}</Link></Button><Button asChild variant="outline"><Link to={historyHref}><Clock3 size={15} /> Riwayat</Link></Button><Button asChild className="primary-action"><Link to={createVisitHref}><Plus size={15} /> Catat kunjungan</Link></Button></div>} />
    <div className="ph-visit-detail-meta"><Badge variant="outline">{segmentInfo[segment].label}</Badge>{paymentBadge(item.status_pembayaran)}{scope && <Badge variant="outline">{scope}</Badge>}</div>
    <div className="collection-segment-detail-grid">
      <DetailCard title="Identitas rekening" description="Informasi debitur, kantor, dan AO." fields={[
        ['Nama debitur', item.nama_nasabah], ['Nomor rekening', item.no_rekening], ['Kode kantor', item.kode_kantor], ['Nama kantor', item.nama_kantor], ['Kode AO', item.kode_ao], ['Nama AO', item.nama_ao], ['Jabatan AO', item.job_position_ao], ['Kode group 1', item.kode_group1], ['Nama kankas', item.nama_kankas], ['Kode group 2', item.kode_group2],
      ]} />
      <DetailCard title="Snapshot dan tunggakan" description={`Closing ${formatDate(closingDate)} · Actual ${formatDate(actualDate)} · Nominal memakai baki debet.`} fields={[
        ['DPD closing', item.hari_menunggak_closing === null ? null : `${item.hari_menunggak_closing} hari`], ['DPD actual', item.hari_menunggak_actual === null ? null : `${item.hari_menunggak_actual} hari`], ['Nominal closing', formatCurrency(item.nominal_closing)], ['Nominal actual', formatCurrency(item.nominal_actual)], ['Selisih nominal', formatCurrency(item.selisih_nominal)], ['Kolektibilitas', item.kolektibilitas], ['Nilai CKPN', formatCurrency(item.nilai_ckpn)], ['Tunggakan pokok', formatCurrency(item.tunggakan_pokok)], ['Tunggakan bunga', formatCurrency(item.tunggakan_bunga)], ['Hari tunggakan pokok', item.hari_menunggak_pokok], ['Hari tunggakan bunga', item.hari_menunggak_bunga],
      ]} />
      <DetailCard title="Pembayaran dan kewajiban" description="Ringkasan periode dan jadwal angsuran." fields={[
        ['Tanggal snapshot kewajiban', formatDate(obligationSnapshotDate)],
        ['Tanggal jatuh tempo', formatDate(item.tgl_jatuh_tempo)], ['Kewajiban angsuran pokok', formatCurrency(item.kewajiban_angsuran_pokok)], ['Kewajiban angsuran bunga', formatCurrency(item.kewajiban_angsuran_bunga)], ['Angsuran pokok periode', formatCurrency(item.angsuran_pokok_periode)], ['Angsuran bunga periode', formatCurrency(item.angsuran_bunga_periode)], ['Angsuran denda periode', formatCurrency(item.angsuran_denda_periode)], ['Diskon bunga periode', formatCurrency(item.diskon_bunga_periode)], ['Total transaksi kredit', formatCurrency(item.total_transaksi_kredit)], ['Status pembayaran', item.status_pembayaran], ['Status portofolio', item.status_portofolio],
      ]} />
      <Card className="panel-card ph-visit-detail-card"><CardHeader className="panel-heading"><div><CardTitle>Alamat, virtual account, dan cleansing</CardTitle><CardDescription>Informasi tambahan rekening dan kelengkapan mapping.</CardDescription></div><CircleAlert size={17} className="panel-icon" /></CardHeader><CardContent className="ph-visit-fields"><div className="ph-visit-note"><span>Alamat</span><p>{displayValue(item.alamat)}</p></div><Field label="VA Mandiri" value={item.va_mandiri} /><Field label="VA Permata" value={item.va_permata} /><Field label="Wajib cleansing" value={item.wajib_cleansing === true || item.wajib_cleansing === 1 || item.wajib_cleansing === '1' || item.wajib_cleansing === 'true' ? 'Ya' : item.wajib_cleansing === false || item.wajib_cleansing === 0 || item.wajib_cleansing === '0' || item.wajib_cleansing === 'false' ? 'Tidak' : null} /><div className="ph-visit-note"><span>Keterangan cleansing</span><p>{displayValue(item.keterangan_cleansing)}</p></div></CardContent></Card>
    </div>
    <Card className="panel-card ph-visit-history-card">
      <CardHeader className="panel-heading">
        <div><CardTitle>Riwayat kunjungan</CardTitle><CardDescription>{recentVisitCount ? `${countFormatter.format(recentVisitCount)} catatan tersimpan untuk rekening ini.` : 'Belum ada catatan kunjungan pada rekening ini.'}</CardDescription></div>
        <Button asChild variant="outline" size="sm"><Link to={historyHref}>Lihat semua <ArrowRight size={14} /></Link></Button>
      </CardHeader>
      <CardContent>
        {visitHistoryError ? <div className="ph-amount-call-notice" role="status">{visitHistoryError}</div> : recentVisits.length ? <div className="ph-visit-history-list">{recentVisits.map((visit) => <Link to={`/kredit/kunjungan/${encodeURIComponent(visit.id)}?return_to=${encodeURIComponent(historyHref)}`} className="ph-visit-history-row" key={visit.id}><span className="ph-visit-history-icon"><MapPin size={16} /></span><span className="ph-visit-history-main"><strong>{visit.action_code || visit.action_type || 'Kunjungan'}</strong><span>{visit.note || 'Tidak ada keterangan.'}</span><small>{visit.author_id || 'Petugas'} · {visit.location || 'Lokasi tidak tersedia'} · {visit.created_at ? formatDateTime(visit.created_at) : 'Waktu tidak tersedia'}</small></span><ArrowRight size={16} className="ph-visit-history-arrow" /></Link>)}</div> : <div className="ph-visit-empty"><MapPin size={19} /><strong>Belum ada riwayat kunjungan</strong><p>Catatan kunjungan yang dapat Anda lihat akan muncul di sini.</p></div>}
      </CardContent>
    </Card>
  </div>
}

function formatCount(value: number | string | null | undefined) {
  if (value === null || value === undefined || value === '') return 'Data tidak tersedia'
  const parsed = Number(value)
  return Number.isFinite(parsed) ? countFormatter.format(parsed) : 'Data tidak tersedia'
}

function stateTitle(state: LoadState) {
  if (state === 'unauthorized') return 'Sesi login berakhir'
  if (state === 'forbidden') return 'Akses tidak tersedia'
  if (state === 'unavailable') return 'Sumber data belum tersedia'
  if (state === 'not-found') return 'Data rekening tidak tersedia'
  return 'Data gagal dimuat'
}

function SegmentState({ title, message }: { title: string; message: string }) {
  return <div className="ph-request-state" role="alert"><Search size={20} /><strong>{title}</strong><p>{message}</p></div>
}

function SummaryMetric({ label, value, icon }: { label: string; value: string; icon: ReactNode }) {
  return <Card className="summary-mini"><CardContent><span className="summary-mini-icon">{icon}</span><span className="summary-mini-label">{label}</span><strong>{value}</strong></CardContent></Card>
}

function DetailCard({ title, description, fields }: { title: string; description: string; fields: Array<[string, unknown]> }) {
  return <Card className="panel-card ph-visit-detail-card"><CardHeader className="panel-heading"><div><CardTitle>{title}</CardTitle><CardDescription>{description}</CardDescription></div></CardHeader><CardContent className="ph-visit-fields">{fields.map(([label, value]) => <Field key={label} label={label} value={value} />)}</CardContent></Card>
}

function Field({ label, value }: { label: string; value: unknown }) {
  return <div className="ph-visit-field"><span>{label}</span><strong>{displayValue(value)}</strong></div>
}
