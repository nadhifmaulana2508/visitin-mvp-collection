import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { ArrowDown, ArrowLeft, ArrowRight, CalendarClock, Check, ChevronLeft, ChevronRight, CreditCard, Download, ListFilter, MapPin, Minus, RotateCcw, Search, UserRound, Wallet } from 'lucide-react'
import { CollectionVisitActionBadge } from '@/components/collection-visit-action-badge'
import { CollectionFiltersPopover } from '@/components/collection-office-filter'
import { FilterMenuSelect } from '@/components/filter-menu-select'
import { VisitinKpis, type VisitinKpiItem } from '@/components/visitin-kpis'
import { VisitinTable, type DataTableDateRange, type DataTableServerColumnFilter, type DataTableServerSorting } from '@/components/data-table'
import { PageHeader } from '@/components/page-header'
import { Badge, PillBadge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { formatPhCurrency } from '@/lib/collection-ph-api'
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
  const initialClosingDate = searchParams.get('closing_date') || defaultClosingDate()
  const initialActualDate = searchParams.get('actual_date') || today
  const [closingDate, setClosingDate] = useState(initialClosingDate)
  const [actualDate, setActualDate] = useState(initialActualDate)
  const [korwil, setKorwil] = useState(searchParams.get('korwil') || 'all')
  const [office, setOffice] = useState(searchParams.get('kode_kantor') || 'all')
  const [actionType, setActionType] = useState(searchParams.get('jenis_tindakan') || '')
  const [actionCode, setActionCode] = useState(searchParams.get('kode_tindakan') || '')
  const [segmentFilter, setSegmentFilter] = useState(searchParams.get('segment') || '')
  const [search, setSearch] = useState(searchParams.get('q') || '')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [dateRange, setDateRange] = useState<DataTableDateRange>(() => {
    const from = searchParams.get('created_from') || (searchParams.has('closing_date') ? localDate(new Date(`${initialClosingDate}T00:00:00`).setDate(new Date(`${initialClosingDate}T00:00:00`).getDate() + 1)) : `${today.slice(0, 7)}-01`)
    const to = searchParams.get('created_to') || initialActualDate
    if (searchParams.get('date_all') === '1') return null
    const preset = from === `${today.slice(0, 7)}-01` && to === today ? 'month' : 'custom'
    return { preset, from, to }
  })
  const [columnFilters, setColumnFilters] = useState<Record<string, string>>(() => Object.fromEntries(['visitDate', 'debtor', 'account', 'segment', 'actionType', 'actionCode', 'location', 'promiseAmount', 'amountCollect', 'bakiDebet', 'branch', 'ao', 'author'].map((key) => [key, searchParams.get(({ visitDate: 'visit_date', actionType: 'action_type_filter', actionCode: 'kode_tindakan', promiseAmount: 'promise_amount', amountCollect: 'amount_collect', bakiDebet: 'baki_debet' } as Record<string, string>)[key] || key) || ''])))
  const [sortBy, setSortBy] = useState(searchParams.get('sort_by') || '')
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>(searchParams.get('sort_dir') === 'asc' ? 'asc' : 'desc')
  const [page, setPage] = useState(Math.max(1, Number(searchParams.get('page')) || 1))
  const [perPage, setPerPage] = useState(Math.max(1, Number(searchParams.get('per_page')) || 25))
  const [data, setData] = useState<CreditVisitListResponse | null>(null)
  const [state, setState] = useState<RequestState>('loading')
  const [errorMessage, setErrorMessage] = useState('')
  const [actionCatalog, setActionCatalog] = useState<CreditVisitAction[]>([])
  const [comparison, setComparison] = useState<CreditVisitListResponse | null>(null)

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search.trim()), 250)
    return () => window.clearTimeout(timer)
  }, [search])

  const paramsKey = useMemo(() => {
    const params = new URLSearchParams({ closing_date: closingDate, actual_date: actualDate, page: String(page), per_page: String(perPage) })
    if (dateRange) { params.set('created_from', dateRange.from); params.set('created_to', dateRange.to) }
    else params.set('date_all', '1')
    if (office !== 'all') params.set('kode_kantor', office)
    if (korwil !== 'all') params.set('korwil', korwil)
    if (actionType) params.set('jenis_tindakan', actionType)
    if (debouncedSearch) params.set('q', debouncedSearch)
    if (sortBy) { params.set('sort_by', sortBy); params.set('sort_dir', sortDirection) }
    const queryKeys: Record<string, string> = { visitDate: 'visit_date', debtor: 'debtor', account: 'account', segment: 'segment', actionType: 'action_type_filter', actionCode: 'kode_tindakan', location: 'location', promiseAmount: 'promise_amount', amountCollect: 'amount_collect', bakiDebet: 'baki_debet', branch: 'branch', ao: 'ao', author: 'author' }
    for (const [key, value] of Object.entries(columnFilters)) if (value) params.set(queryKeys[key] || key, value)
    return params.toString()
  }, [closingDate, actualDate, dateRange, page, perPage, office, korwil, actionType, debouncedSearch, sortBy, sortDirection, columnFilters])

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

  const comparisonRange = useMemo(() => {
    if (!dateRange) return null
    const fromDate = new Date(`${dateRange.from}T00:00:00`)
    const toDate = new Date(`${dateRange.to}T00:00:00`)
    const days = Math.max(1, Math.round((toDate.getTime() - fromDate.getTime()) / 86400000) + 1)
    const priorTo = new Date(fromDate); priorTo.setDate(priorTo.getDate() - 1)
    const priorFrom = new Date(priorTo); priorFrom.setDate(priorFrom.getDate() - days + 1)
    return { from: localDate(priorFrom), to: localDate(priorTo), label: dateRange.preset === 'month' ? 'vs bulan lalu' : dateRange.preset === 'today' ? 'vs kemarin' : 'vs periode lalu' }
  }, [dateRange])

  useEffect(() => {
    if (!comparisonRange) { setComparison(null); return }
    const controller = new AbortController()
    const params = new URLSearchParams(paramsKey)
    params.set('created_from', comparisonRange.from)
    params.set('created_to', comparisonRange.to)
    params.delete('date_all')
    params.set('page', '1')
    params.set('per_page', '1')
    params.set('lightweight', '1')
    loadCreditVisits(basePath, params, controller.signal).then(setComparison).catch((error: unknown) => {
      if (!(error instanceof DOMException && error.name === 'AbortError')) setComparison(null)
    })
    return () => controller.abort()
  }, [basePath, paramsKey, comparisonRange])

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
    setDateRange({ preset: 'month', from: `${now.slice(0, 7)}-01`, to: now })
    setKorwil('all')
    setOffice('all')
    setActionType('')
    setColumnFilters({})
    setSearch('')
    setSortBy('')
    setSortDirection('desc')
    setPerPage(25)
    setPage(1)
  }

  function updateColumnFilter(id: string, value: string) {
    setColumnFilters((current) => ({ ...current, [id]: value }))
    setPage(1)
  }

  function makeTrend(current: number, previous: number) {
    const difference = current - previous
    const percent = previous === 0 ? null : Math.round(Math.abs(difference) / previous * 100)
    return { direction: difference > 0 ? 'up' as const : difference < 0 ? 'down' as const : 'flat' as const, icon: difference > 0 ? <ArrowRight size={13} /> : difference < 0 ? <ArrowDown size={13} /> : <Minus size={13} />, label: difference === 0 ? '0%' : `${difference > 0 ? '+' : ''}${countFormatter.format(difference)}${percent === null ? '' : ` · ${percent}%`}`, context: comparisonRange?.label, tone: difference > 0 ? 'positive' as const : difference < 0 ? 'negative' as const : 'neutral' as const }
  }

  const pagination = data?.pagination
  const selectedOffice = data?.offices.find((item) => item.kode_kantor === office)
  const selectedKorwil = data?.korwils.find((item) => item.key === korwil)
  const summary = data?.summary
  const previousSummary = comparison?.summary
  const kpiItems: VisitinKpiItem[] = [
    { id: 'visits', label: 'Kunjungan', value: summary ? countFormatter.format(summary.visit_count) : '—', icon: <MapPin size={16} />, trend: summary && previousSummary && comparisonRange ? makeTrend(summary.visit_count, previousSummary.visit_count) : undefined },
    { id: 'debtors', label: 'Debitur dikunjungi', value: summary ? countFormatter.format(summary.debtor_count) : '—', icon: <UserRound size={16} />, trend: summary && previousSummary && comparisonRange ? makeTrend(summary.debtor_count, previousSummary.debtor_count) : undefined },
    { id: 'employees', label: 'Petugas', value: summary ? countFormatter.format(summary.employee_count) : '—', icon: <UserRound size={16} />, trend: summary && previousSummary && comparisonRange ? makeTrend(summary.employee_count, previousSummary.employee_count) : undefined },
  ]
  const officeOptions = (data?.offices || []).map((item) => ({ value: item.kode_kantor, label: `${item.kode_kantor} · ${item.nama_kantor}` }))
  const columnFiltersForTable: DataTableServerColumnFilter[] = [
    { id: 'visitDate', label: 'Waktu', value: columnFilters.visitDate || '', onChange: (value) => updateColumnFilter('visitDate', value), inputType: 'date' },
    { id: 'debtor', label: 'Debitur', value: columnFilters.debtor || '', onChange: (value) => updateColumnFilter('debtor', value), placeholder: 'Cari nama debitur' },
    { id: 'account', label: 'Rekening', value: columnFilters.account || '', onChange: (value) => updateColumnFilter('account', value), placeholder: 'Cari nomor rekening' },
    { id: 'segment', label: 'Status kredit', value: columnFilters.segment || '', onChange: (value) => updateColumnFilter('segment', value), options: (data?.allowed_segments || []).map((value) => ({ value, label: value })) },
    { id: 'actionType', label: 'Jenis tindakan', value: actionType, onChange: setActionType, options: [{ value: 'KUNJUNGAN', label: 'Kunjungan' }, { value: 'TELEPON', label: 'Telepon' }] },
    { id: 'actionCode', label: 'Hasil kunjungan', value: columnFilters.actionCode || '', onChange: (value) => updateColumnFilter('actionCode', value), options: actionCatalog.map((action) => ({ value: action.kode_tindakan, label: `${action.kode_tindakan} · ${action.nama_tindakan}` })) },
    { id: 'location', label: 'Lokasi', value: columnFilters.location || '', onChange: (value) => updateColumnFilter('location', value), options: ['Rumah', 'Tempat Usaha', 'Kantor'].map((value) => ({ value, label: value })) },
    { id: 'promiseAmount', label: 'Nominal janji', value: columnFilters.promiseAmount || '', onChange: (value) => updateColumnFilter('promiseAmount', value), placeholder: 'Cari nominal' },
    { id: 'amountCollect', label: 'Amount collect', value: columnFilters.amountCollect || '', onChange: (value) => updateColumnFilter('amountCollect', value), placeholder: 'Cari nominal' },
    { id: 'bakiDebet', label: 'Baki debet actual', value: columnFilters.bakiDebet || '', onChange: (value) => updateColumnFilter('bakiDebet', value), placeholder: 'Cari nominal' },
    { id: 'branch', label: 'Kantor', value: office === 'all' ? '' : office, onChange: (value) => { setOffice(value || 'all'); setPage(1) }, options: officeOptions },
    { id: 'ao', label: 'AO', value: columnFilters.ao || '', onChange: (value) => updateColumnFilter('ao', value), placeholder: 'Cari kode AO' },
    { id: 'author', label: 'Petugas', value: columnFilters.author || '', onChange: (value) => updateColumnFilter('author', value), placeholder: 'Cari nama petugas' },
    { id: 'korwil', label: 'Korwil', value: korwil === 'all' ? '' : korwil, onChange: (value) => { setKorwil(value || 'all'); setPage(1) }, options: (data?.korwils || []).map((item) => ({ value: item.key, label: item.label })) },
  ]
  const columns = [
    { accessorKey: 'created_at', id: 'visitDate', header: 'Waktu', cell: ({ row }: any) => <Link to={visitHref(row.original.id, recapReturnTo)} className="ph-visit-time-link">{formatDateTime(row.original.created_at)}</Link> },
    { accessorKey: 'debtor_name', id: 'debtor', header: 'Debitur', cell: ({ row }: any) => <Link to={visitHref(row.original.id, recapReturnTo)} className="ph-visit-debtor-link"><strong>{row.original.debtor_name || 'Nama tidak tersedia'}</strong><small className="ph-visit-secondary">{row.original.address || 'Alamat belum tersedia'}</small></Link> },
    { accessorKey: 'account', id: 'account', header: 'Rekening', cell: ({ row }: any) => <Link to={visitHref(row.original.id, recapReturnTo)} className="ph-visit-debtor-link"><strong>{row.original.account}</strong><small>{row.original.branch_code} · {row.original.branch_name || 'Kantor'}</small></Link> },
    { accessorKey: 'segment', id: 'segment', header: 'Status kredit', enableSorting: false, cell: ({ row }: any) => <Badge variant="outline">{row.original.segment || '—'}</Badge> },
    { accessorKey: 'action_code', id: 'actionCode', header: 'Hasil kunjungan', enableSorting: false, cell: ({ row }: any) => <div className="ph-visit-action-result"><CollectionVisitActionBadge code={row.original.action_code} /><small className="ph-visit-secondary">{row.original.action_type || '—'}</small></div> },
    { accessorKey: 'location', id: 'location', header: 'Lokasi', enableSorting: false, cell: ({ row }: any) => <>{row.original.location || '—'}<small className="ph-visit-secondary">Ditemui: {row.original.person_met || '—'}</small></> },
    { accessorKey: 'latest_promise_amount', id: 'promiseAmount', header: 'Nominal janji', cell: ({ row }: any) => <>{formatCurrency(row.original.latest_promise_amount)}{row.original.latest_promise_date && <small>{formatDate(row.original.latest_promise_date)}</small>}</> },
    { accessorKey: 'amount_collect', id: 'amountCollect', header: 'Amount collect', cell: ({ row }: any) => formatCurrency(row.original.amount_collect) },
    { accessorKey: 'baki_debet_actual', id: 'bakiDebet', header: 'Baki debet actual', cell: ({ row }: any) => <strong>{formatCurrency(row.original.baki_debet_actual)}</strong> },
    { accessorKey: 'branch_name', id: 'branch', header: 'Kantor / AO', cell: ({ row }: any) => <>{row.original.branch_name || row.original.branch_code || '—'}<small className="ph-visit-secondary">AO {row.original.ao_code || '—'}</small></> },
    { accessorKey: 'author_name', id: 'author', header: 'Petugas', enableSorting: false, cell: ({ row }: any) => row.original.author_name || 'Petugas' },
  ]
  const hasExternalFilters = Boolean(search.trim() || office !== 'all' || korwil !== 'all' || actionType || Object.values(columnFilters).some(Boolean) || dateRange === null || (dateRange && (dateRange.from !== `${today.slice(0, 7)}-01` || dateRange.to !== today)) || closingDate !== defaultClosingDate() || actualDate !== today)
  const resetTableFilters = () => { setSearch(''); setColumnFilters({}); setOffice('all'); setKorwil('all'); setActionType(''); setDateRange({ preset: 'month', from: `${today.slice(0, 7)}-01`, to: today }); setPage(1) }
  const recapReturnTo = `/collection/kredit/kunjungan?${paramsKey}`
  return <div className="page-stack credit-visit-recap-page">
    <VisitinKpis items={kpiItems} ariaLabel="Ringkasan rekap kunjungan kredit" columns={3} className="ph-visit-recap-kpis" />
    <section className="credit-prospect-list" aria-busy={state === 'loading'}>
      <div className="credit-table-content">
        <VisitinTable
          ariaLabel="Daftar rekap kunjungan kredit"
          columns={columns}
          data={data?.items || []}
          variant="standard"
          enableSorting
          serverColumnFilters={columnFiltersForTable}
          serverSorting={sortBy ? { id: sortBy, desc: sortDirection === 'desc' } : null}
          onServerSortingChange={(sorting: DataTableServerSorting) => { setSortBy(sorting?.id || ''); setSortDirection(sorting?.desc ? 'desc' : 'asc'); setPage(1) }}
          externalFilterActive={hasExternalFilters}
          onResetExternalFilters={resetTableFilters}
          toolbar={<div className="credit-search"><Search size={16} /><Input value={search} onChange={(event) => { setSearch(event.target.value); setPage(1) }} placeholder="Cari di semua kolom…" aria-label="Cari di semua kolom rekap kunjungan kredit" /></div>}
          dateFilter={{ getDate: (visit) => visit.created_at, defaultPreset: 'month', server: true, value: dateRange, onChange: (range) => { setDateRange(range); setPage(1) } }}
          toolbarAfterDate={<CollectionFiltersPopover korwils={data?.korwils || []} offices={data?.offices || []} korwilValue={korwil} officeValue={office} panelClassName="ph-visit-filter-panel" additionalActiveCount={Number(closingDate !== defaultClosingDate()) + Number(actualDate !== today) + Number(actionType !== '') + Number(perPage !== 25)} onKorwilChange={(value) => { setKorwil(value); setPage(1) }} onOfficeChange={(value) => { setOffice(value); setPage(1) }} onResetAdditional={resetFilters}>
            <div className="collection-filter-extra-grid">
              <label className="ph-created-filter"><span>Closing snapshot</span><Input type="month" value={closingDate.slice(0, 7)} max={previousMonth(actualDate)} aria-label="Bulan closing" onChange={(event) => { setClosingDate(monthEndDate(`${event.target.value}-01`)); setPage(1) }} /></label>
              <label className="ph-created-filter"><span>Actual snapshot</span><Input type="date" value={actualDate} min={closingDate} max={today} aria-label="Tanggal actual" onChange={(event) => { setActualDate(event.target.value); setPage(1) }} /></label>
              <div className="collection-office-filter-field"><Label htmlFor="credit-visit-action-type">Jenis tindakan</Label><FilterMenuSelect id="credit-visit-action-type" ariaLabel="Filter jenis tindakan" value={actionType || 'all'} onValueChange={(value) => { setActionType(value === 'all' ? '' : value); setPage(1) }} options={[{ value: 'all', label: 'Semua jenis' }, { value: 'KUNJUNGAN', label: 'Kunjungan' }, { value: 'TELEPON', label: 'Telepon' }, { value: 'LAINNYA', label: 'Lainnya' }]} /></div>
              <div className="collection-office-filter-field"><Label htmlFor="credit-visit-page-size">Jumlah baris</Label><FilterMenuSelect id="credit-visit-page-size" ariaLabel="Jumlah baris per halaman" value={String(perPage)} onValueChange={(value) => { setPerPage(Number(value)); setPage(1) }} options={[{ value: '25', label: '25 baris' }, { value: '50', label: '50 baris' }, { value: '100', label: '100 baris' }]} /></div>
            </div>
          </CollectionFiltersPopover>}
          headerIcons={{ visitDate: CalendarClock, debtor: UserRound, account: CreditCard, segment: Check, actionCode: Check, location: MapPin, promiseAmount: Wallet, amountCollect: Wallet, bakiDebet: Wallet, branch: MapPin, ao: UserRound, author: UserRound }}
          cellClassNames={{ promiseAmount: 'text-right', amountCollect: 'text-right', bakiDebet: 'text-right' }}
          mobileCardMode="auto"
          renderMobileRow={({ original: visit }) => <Link to={visitHref(visit.id, recapReturnTo)} className="ph-visit-mobile-card ph-visit-recap-mobile-card">
            <div className="ph-visit-recap-mobile-heading"><div><strong>{visit.debtor_name || 'Nama tidak tersedia'}</strong><span>{visit.account} · {visit.branch_code} · {visit.branch_name || 'Kantor'}</span></div><Badge variant="outline">{visit.segment || '—'}</Badge></div>
            <div className="ph-visit-recap-mobile-meta"><CollectionVisitActionBadge code={visit.action_code} /><span>{visit.action_type || 'Tindakan'} · {visit.location || 'Lokasi tidak tersedia'} · {visit.person_met || 'Belum dicatat'}</span><span>{visit.author_name || 'Petugas'} · {formatDateTime(visit.created_at)}</span></div>
            <span className="ph-visit-mobile-note">{visit.address || 'Alamat belum tersedia'}</span>
            <div className="ph-visit-mobile-values"><span>Janji bayar<strong>{formatCurrency(visit.latest_promise_amount)}</strong><small>{visit.latest_promise_date ? formatDate(visit.latest_promise_date) : 'Belum ada janji'}</small></span><span>Amount collect<strong>{formatCurrency(visit.amount_collect)}</strong></span><span>Baki debet actual<strong>{formatCurrency(visit.baki_debet_actual)}</strong></span></div>
          </Link>}
          emptyContent={<div className="credit-table-empty-content"><strong>{pagination?.total_rows ? 'Tidak ada kunjungan yang cocok' : 'Belum ada catatan kunjungan kredit'}</strong><span>{pagination?.total_rows ? 'Ubah pencarian atau pilihan filter.' : 'Kunjungan kredit yang disimpan akan tampil di sini.'}</span></div>}
          pagination={{ pageIndex: (pagination?.page || page) - 1, pageSize: pagination?.per_page || perPage, pageCount: Math.max(1, pagination?.total_pages || 1), totalRows: pagination?.total_rows || 0, label: `Menampilkan ${pagination?.total_rows ? ((pagination.page - 1) * pagination.per_page + 1) : 0}–${Math.min((pagination?.page || page) * (pagination?.per_page || perPage), pagination?.total_rows || 0)} dari ${countFormatter.format(pagination?.total_rows || 0)} kunjungan`, pageSizeOptions: [25, 50, 100], onPageChange: (index) => setPage(index + 1), onPageSizeChange: (size) => { setPerPage(size); setPage(1) }, statusText: 'Data diperbarui dari server' }}
          emptyMessage={state === 'loading' ? 'Memuat kunjungan kredit…' : state !== 'ready' ? errorMessage || 'Kunjungan kredit gagal dimuat.' : 'Belum ada catatan kunjungan kredit.'}
        />
      </div>
    </section>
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
