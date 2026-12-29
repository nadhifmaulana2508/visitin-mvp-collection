import { useEffect, useMemo, useRef, useState } from 'react'
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query'
import type { ColumnDef } from '@tanstack/react-table'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { ArrowLeft, ArrowRight, Building2, CalendarClock, Download, FileSpreadsheet, MapPin, Search, Trash2, Upload, UsersRound, Wallet, WalletCards } from 'lucide-react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { CollectionFiltersPopover } from '@/components/collection-office-filter'
import { FilterMenuSelect } from '@/components/filter-menu-select'
import { PageHeader } from '@/components/page-header'
import { collectionNavigationLabels } from '@/components/collection-navigation'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { VisitinTable, type DataTableDateRange } from '@/components/data-table'
import { VisitinKpis, type VisitinKpiItem } from '@/components/visitin-kpis'
import { Checkbox } from '@/components/ui/checkbox'
import { appContext } from '@/lib/app-context'
import { formatPhCurrency, formatPhDate } from '@/lib/collection-ph-api'
import { deletePhPicMappings, importPhDpkAccounts, loadPhMappingAccounts, loadPhMappingProgress, type PhMappingOfficeItem, type PhMappingProgressItem } from '@/lib/collection-ph-mapping-api'
import { parseCollectionPhDpkFile } from '@/lib/collection-ph-dpk-import'
import { handleTableArrowKey } from '@/lib/table-keyboard-navigation'
import { requireXlsxBlob } from '@/lib/xlsx-download'

const countFormatter = new Intl.NumberFormat('id-ID')
const defaultClosingDate = '2026-11-30'
const todayJakarta = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date())
const dayAfter = (value: string) => {
  const [year, month, day] = value.split('-').map(Number)
  if (!year || !month || !day) return ''
  return new Date(Date.UTC(year, month - 1, day + 1)).toISOString().slice(0, 10)
}
const defaultMappingVisitRange = (closing: string, actual: string): NonNullable<DataTableDateRange> => {
  const actualParts = actual.split('-')
  const monthStart = actualParts.length === 3 ? `${actualParts[0]}-${actualParts[1]}-01` : actual
  const minimumStart = dayAfter(closing)
  return { preset: 'month', from: monthStart > minimumStart ? monthStart : minimumStart, to: actual }
}
const accountHref = (account: string, query: string) => `/hapus-buku/${encodeURIComponent(account)}${query ? `?${query}` : ''}`
const isUnmappedTeamRow = (item: PhMappingProgressItem) => item.team_type === 'unmapped' || (item.team_type === 'dpk' && item.mapping_status === 'unmapped')

function PageStatus({ state, message }: { state: 'loading' | 'error' | 'empty'; message?: string }) {
  return <div className="ph-visit-empty" role={state === 'error' ? 'alert' : 'status'}>
    {state === 'loading' ? <span className="ph-loading-pulse" /> : <Search size={19} />}
    <strong>{state === 'loading' ? 'Memuat data progres…' : state === 'empty' ? 'Belum ada rekening yang dipetakan' : 'Data progres tidak dapat dimuat'}</strong>
    {message && <p>{message}</p>}
  </div>
}

function useSnapshotParams(searchParams: URLSearchParams) {
  return useMemo(() => ({
    created: searchParams.get('created') || defaultClosingDate,
    actualDate: searchParams.get('actual_date') || todayJakarta(),
    office: searchParams.get('kode_kantor') || 'all',
    korwil: searchParams.get('korwil') || 'all',
  }), [searchParams])
}

export function CollectionPhMappingProgressPage() {
  const basePath = (appContext?.basePath || '').replace(/\/$/, '')
  const queryClient = useQueryClient()
  const [searchParams, setSearchParams] = useSearchParams()
  const snapshot = useSnapshotParams(searchParams)
  const [created, setCreated] = useState(snapshot.created)
  const [actualDate, setActualDate] = useState(snapshot.actualDate)
  const [office, setOffice] = useState(snapshot.office)
  const [korwil, setKorwil] = useState(snapshot.korwil)
  const [employee, setEmployee] = useState(searchParams.get('employee_id') || 'all')
  const initialTeamType = searchParams.get('team_type')
  const [teamType, setTeamType] = useState<'all' | 'dpk' | 'task_force'>(
    initialTeamType === 'all' || initialTeamType === 'dpk' || initialTeamType === 'task_force'
      ? initialTeamType
      : searchParams.get('include_dpk') === '1' ? 'all' : 'task_force',
  )
  const [search, setSearch] = useState(searchParams.get('q') || '')
  const [visitDateRange, setVisitDateRange] = useState<DataTableDateRange>(() => {
    if (searchParams.get('visit_period') === 'all') return null
    const defaultRange = defaultMappingVisitRange(snapshot.created, snapshot.actualDate)
    const from = searchParams.get('visit_from')
    const to = searchParams.get('actual_date') || snapshot.actualDate
    if (!from || (from === defaultRange.from && to === defaultRange.to)) return defaultRange
    return { preset: 'custom', from, to }
  })
  const [promiseDateScope, setPromiseDateScope] = useState<'current_month' | 'all'>(searchParams.get('promise_date_scope') === 'all' ? 'all' : 'current_month')
  const mappingStatusParam = searchParams.get('mapping_status')
  const initialMappingStatus = mappingStatusParam === 'mapped' || mappingStatusParam === 'unmapped' ? mappingStatusParam : 'all'
  const initialPage = Math.max(1, Number(searchParams.get('page')) || 1)
  const initialPageSize = ['25', '50', '100'].includes(searchParams.get('page_size') || '') ? searchParams.get('page_size')! : '25'
  const [mappingStatus, setMappingStatus] = useState<'all' | 'mapped' | 'unmapped'>(initialMappingStatus)
  const [pageSize, setPageSize] = useState(initialPageSize)
  const [page, setPage] = useState(initialPage)
  const [deleteTarget, setDeleteTarget] = useState<PhMappingProgressItem | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [recapMode, setRecapMode] = useState<'employee' | 'office'>(searchParams.get('recap_mode') === 'office' ? 'office' : 'employee')
  const [dpkImportOpen, setDpkImportOpen] = useState(false)
  const [dpkImportFileName, setDpkImportFileName] = useState('')
  const [dpkImportAccounts, setDpkImportAccounts] = useState<string[]>([])
  const [dpkImportError, setDpkImportError] = useState('')
  const [dpkImportSaving, setDpkImportSaving] = useState(false)
  const dpkFileInput = useRef<HTMLInputElement>(null)
  const [officePage, setOfficePage] = useState(initialPage)
  const canDeleteMapping = appContext?.canManageRbac === true || appContext?.phMappingActions?.canDelete === true
  const canExportMapping = appContext?.canManageRbac === true || appContext?.phMappingActions?.canExport === true
  const canImportDpk = appContext?.canManageRbac === true

  useEffect(() => {
    const params = new URLSearchParams(searchParams)
    const setOrDelete = (key: string, value: string, defaultValue: string) => {
      if (value === defaultValue) params.delete(key)
      else params.set(key, value)
    }
    setOrDelete('created', created, defaultClosingDate)
    setOrDelete('actual_date', actualDate, todayJakarta())
    setOrDelete('kode_kantor', office, 'all')
    setOrDelete('korwil', korwil, 'all')
    setOrDelete('employee_id', employee, 'all')
    setOrDelete('team_type', teamType, 'task_force')
    params.delete('include_dpk')
    setOrDelete('q', search.trim(), '')
    setOrDelete('promise_date_scope', promiseDateScope, 'current_month')
    setOrDelete('mapping_status', mappingStatus, 'all')
    setOrDelete('page_size', pageSize, '25')
    setOrDelete('recap_mode', recapMode, 'employee')
    setOrDelete('page', String(recapMode === 'office' ? officePage : page), '1')
    if (visitDateRange) {
      params.set('visit_from', visitDateRange.from)
      params.delete('visit_period')
    } else {
      params.delete('visit_from')
      params.set('visit_period', 'all')
    }
    const currentQuery = searchParams.toString()
    if (params.toString() !== currentQuery) setSearchParams(params, { replace: true })
  }, [created, actualDate, office, korwil, employee, teamType, search, promiseDateScope, visitDateRange, mappingStatus, pageSize, page, recapMode, officePage, searchParams, setSearchParams])

  const progressQuery = useQuery({
    queryKey: ['collection', 'ph-mapping-progress', basePath, created, actualDate, visitDateRange?.from || 'all', promiseDateScope, teamType, mappingStatus, search, page, pageSize, office, korwil, employee, recapMode],
    queryFn: ({ signal }) => {
    const params = new URLSearchParams({ created, actual_date: actualDate, page: String(page), per_page: pageSize })
    params.set('include_office_summary', recapMode === 'office' ? '1' : '0')
    params.set('promise_date_scope', promiseDateScope)
    params.set('mapping_status', mappingStatus)
    params.set('team_type', teamType)
    if (visitDateRange) params.set('visit_from', visitDateRange.from)
    if (search.trim()) params.set('q', search.trim())
    if (office !== 'all') params.set('kode_kantor', office)
    if (korwil !== 'all') params.set('korwil', korwil)
    if (employee !== 'all') params.set('employee_id', employee)
      return loadPhMappingProgress(basePath, params, signal)
    },
    placeholderData: keepPreviousData,
  })
  const data = progressQuery.data ?? null
  const loading = progressQuery.isPending || progressQuery.isPlaceholderData
  const error = progressQuery.error instanceof Error ? progressQuery.error.message : ''

  const employeeOptions = data?.employees || []
  const officeItems = data?.office_items || []
  const filteredOfficeItems = officeItems.filter((item) => mappingStatus === 'all' || (mappingStatus === 'mapped' ? item.mapped_account_count > 0 : item.mapped_account_count === 0))
  const officePageSize = Number(pageSize)
  const officeTotalPages = Math.max(1, Math.ceil(filteredOfficeItems.length / officePageSize))
  const visibleOfficeItems = filteredOfficeItems.slice((officePage - 1) * officePageSize, officePage * officePageSize)
  const hasRecapRows = recapMode === 'employee' ? Boolean(data?.items.length) : filteredOfficeItems.length > 0
  const defaultVisitRange = defaultMappingVisitRange(created, actualDate)
  const visitRangeIsDefault = Boolean(visitDateRange && visitDateRange.from === defaultVisitRange.from && visitDateRange.to === defaultVisitRange.to)
  const filterCount = Number(created !== defaultClosingDate) + Number(actualDate !== todayJakarta()) + Number(employee !== 'all') + Number(mappingStatus !== 'all') + Number(pageSize !== '25') + Number(promiseDateScope !== 'current_month') + Number(teamType !== 'task_force') + Number(search.trim() !== '') + Number(!visitRangeIsDefault)
  const resetFilters = () => {
    setCreated(defaultClosingDate)
    setActualDate(todayJakarta())
    setOffice('all')
    setKorwil('all')
    setEmployee('all')
    setTeamType('task_force')
    setSearch('')
    setVisitDateRange(defaultMappingVisitRange(defaultClosingDate, todayJakarta()))
    setPromiseDateScope('current_month')
    setMappingStatus('all')
    setPageSize('25')
    setPage(1)
    setOfficePage(1)
  }
  const resetPage = () => { setPage(1); setOfficePage(1) }
  const updateVisitDateRange = (range: DataTableDateRange) => {
    if (!range) {
      setVisitDateRange(null)
      resetPage()
      return
    }
    const minimumDate = dayAfter(created)
    const from = range.from < minimumDate ? minimumDate : range.from
    const to = range.to < from ? from : range.to
    setActualDate(to)
    setVisitDateRange({ ...range, from, to })
    resetPage()
  }
  const updateActualDate = (value: string) => {
    const nextActual = value || dayAfter(created)
    if (nextActual <= created) return
    setActualDate(nextActual)
    setVisitDateRange((current) => current ? {
      ...current,
      from: current.from > nextActual ? nextActual : current.from,
      to: nextActual,
    } : null)
    resetPage()
  }
  const updateClosingDate = (value: string) => {
    const nextClosing = value || defaultClosingDate
    const nextActual = actualDate <= nextClosing ? dayAfter(nextClosing) : actualDate
    setCreated(nextClosing)
    setActualDate(nextActual)
    setVisitDateRange((current) => current ? defaultMappingVisitRange(nextClosing, nextActual) : null)
    resetPage()
  }
  const employeeDetailParams = (item: PhMappingProgressItem) => {
    const params = new URLSearchParams({ created, actual_date: actualDate, employee_name: item.employee_name })
    params.set('team_type', item.team_type === 'dpk' ? 'dpk' : item.team_type === 'all' ? 'all' : 'task_force')
    if (office !== 'all') params.set('kode_kantor', office)
    if (korwil !== 'all') params.set('korwil', korwil)
    return params
  }
  const metricDetailFilters = (params: URLSearchParams, metric: 'amount_call' | 'promises') => {
    params.set('range_start', visitDateRange?.from || dayAfter(created))
    if (metric === 'amount_call') {
      params.set('payment_status', 'paid')
      return
    }
    params.set('promise_only', '1')
    params.set('promise_scope', promiseDateScope)
  }
  const employeeMetricHref = (item: PhMappingProgressItem, metric: 'accounts' | 'visited' | 'visits' | 'amount_call' | 'promises') => {
    const params = employeeDetailParams(item)
    params.set('visit_from', visitDateRange?.from || dayAfter(created))
    params.set('mapping_metric', metric)
    if (metric === 'amount_call' || metric === 'promises') metricDetailFilters(params, metric)
    return `/hapus-buku/progres-mapping/${encodeURIComponent(item.employee_id)}?${params}`
  }
  const mappingBreakdownHref = (item: PhMappingProgressItem, metric?: 'amount_call' | 'promises') => {
    const params = new URLSearchParams({
      created,
      actual_date: actualDate,
      team_type: item.team_type === 'dpk' ? 'dpk' : 'task_force',
      pic_status: item.mapping_status || (item.team_type === 'unmapped' ? 'unmapped' : 'mapped'),
    })
    if (office !== 'all') params.set('kode_kantor', office)
    if (korwil !== 'all') params.set('korwil', korwil)
    if (metric) metricDetailFilters(params, metric)
    return `/hapus-buku?${params}`
  }
  const officeMetricHref = (item: PhMappingOfficeItem, metric: 'amount_call' | 'promises') => {
    const params = new URLSearchParams({ created, actual_date: actualDate, kode_kantor: item.kode_kantor, team_type: teamType })
    if (mappingStatus !== 'all') params.set('pic_status', mappingStatus)
    if (employee !== 'all') params.set('pic_employee_id', employee)
    if (korwil !== 'all') params.set('korwil', korwil)
    metricDetailFilters(params, metric)
    return `/hapus-buku?${params}`
  }
  const metricCountLink = (item: PhMappingProgressItem, metric: 'accounts' | 'visited' | 'visits', value: number, label: string) => (
    isUnmappedTeamRow(item)
      ? <Link className="ph-mapping-metric-link" to={mappingBreakdownHref(item)} aria-label={`${label} ${countFormatter.format(value)} untuk ${item.employee_name}`}>{countFormatter.format(value)}</Link>
      : <Link className="ph-mapping-metric-link" to={employeeMetricHref(item, metric)} aria-label={`${label} ${countFormatter.format(value)} untuk ${item.employee_name}`}>
          {countFormatter.format(value)}
        </Link>
  )
  const metricAmountLink = (item: PhMappingProgressItem, metric: 'amount_call' | 'promises', value: string | null, label: string) => {
    if (value === null || Number(value) <= 0) return <strong>{formatPhCurrency(value)}</strong>
    const href = isUnmappedTeamRow(item) ? mappingBreakdownHref(item, metric) : employeeMetricHref(item, metric)
    return <Link className="ph-mapping-metric-link" to={href} aria-label={`${label} ${formatPhCurrency(value)} untuk ${item.employee_name}`}><strong>{formatPhCurrency(value)}</strong></Link>
  }
  const officeAmountLink = (item: PhMappingOfficeItem, metric: 'amount_call' | 'promises', value: string | null, label: string) => value === null || Number(value) <= 0
    ? <strong>{formatPhCurrency(value)}</strong>
    : <Link className="ph-mapping-metric-link" to={officeMetricHref(item, metric)} aria-label={`${label} ${formatPhCurrency(value)} untuk ${item.nama_kantor || `Kantor ${item.kode_kantor}`}`}><strong>{formatPhCurrency(value)}</strong></Link>
  const employeeColumns: ColumnDef<PhMappingProgressItem>[] = [
    { accessorKey: 'employee_name', id: 'employee', header: 'Pegawai', cell: ({ row }) => {
      const item = row.original
      if (isUnmappedTeamRow(item)) return <Link className="ph-mapping-employee-link" to={mappingBreakdownHref(item)}><strong>{item.team_type === 'dpk' ? 'Tim DPK' : 'Tim Task Force'}</strong><small><Badge variant="outline">Belum mapping</Badge></small></Link>
      const params = employeeDetailParams(item)
      const teamLabel = item.team_type === 'dpk' ? ' · Tim DPK' : ''
      return <Link className="ph-mapping-employee-link" to={`/hapus-buku/progres-mapping/${encodeURIComponent(item.employee_id)}?${params}`}><strong>{item.employee_name}</strong><small>{item.employee_id}{item.employee_job_position ? ` · ${item.employee_job_position}` : ''}{teamLabel}</small></Link>
    } },
    { accessorKey: 'office_names', id: 'office', header: 'Kantor', cell: ({ row }) => row.original.office_count === 1 ? row.original.office_names : `${countFormatter.format(row.original.office_count)} kantor` },
    { accessorKey: 'assigned_accounts', id: 'accounts', header: 'Rekening', cell: ({ row }) => metricCountLink(row.original, 'accounts', row.original.assigned_accounts, 'Rekening dipetakan') },
    { accessorKey: 'visited_accounts', id: 'visitedAccounts', header: 'Debitur dikunjungi', cell: ({ row }) => metricCountLink(row.original, 'visited', row.original.visited_accounts, 'Debitur dikunjungi') },
    { accessorKey: 'visit_count', id: 'visits', header: 'Kunjungan', cell: ({ row }) => metricCountLink(row.original, 'visits', row.original.visit_count, 'Kunjungan') },
    { accessorKey: 'total_amount_call', id: 'amountCall', header: 'Amount Call', cell: ({ row }) => metricAmountLink(row.original, 'amount_call', row.original.total_amount_call, 'Amount Call') },
    { accessorKey: 'total_promise_amount', id: 'promiseAmount', header: 'Nominal janji bayar', cell: ({ row }) => metricAmountLink(row.original, 'promises', row.original.total_promise_amount, 'Nominal janji bayar') },
    { accessorKey: 'total_saldo_ph', id: 'phBalance', header: 'Sisa saldo PH', cell: ({ row }) => formatPhCurrency(row.original.total_saldo_ph) },
    { id: 'actions', header: 'Aksi', enableSorting: false, cell: ({ row }) => {
      const item = row.original
      if (isUnmappedTeamRow(item)) return <Button asChild variant="ghost" size="icon-sm" aria-label={`Lihat rekening ${item.employee_name}`}><Link to={mappingBreakdownHref(item)}><ArrowRight size={15} /></Link></Button>
      const params = employeeDetailParams(item)
      return <div className="inline-flex items-center gap-1"><Button asChild variant="ghost" size="icon-sm" aria-label={`Lihat rekening mapping ${item.employee_name}`}><Link to={`/hapus-buku/progres-mapping/${encodeURIComponent(item.employee_id)}?${params}`}><ArrowRight size={15} /></Link></Button>{canDeleteMapping && <Button type="button" variant="ghost" size="icon-sm" aria-label={`Hapus mapping ${item.employee_name}`} onClick={() => setDeleteTarget(item)}><Trash2 size={15} /></Button>}</div>
    } },
  ]
  const officeColumns: ColumnDef<PhMappingOfficeItem>[] = [
    { accessorKey: 'kode_kantor', id: 'code', header: 'Kode' },
    { accessorKey: 'nama_kantor', id: 'office', header: 'Nama kantor', cell: ({ row }) => <strong>{row.original.nama_kantor || `Kantor ${row.original.kode_kantor}`}</strong> },
    { accessorKey: 'employee_count', id: 'employees', header: 'Pegawai', cell: ({ row }) => countFormatter.format(row.original.employee_count) },
    { accessorKey: 'mapped_account_count', id: 'accounts', header: 'Nominatif PH (mapping / total)', cell: ({ row }) => <strong>{countFormatter.format(row.original.mapped_account_count)} / {countFormatter.format(row.original.nominative_count)}</strong> },
    { accessorKey: 'total_saldo_ph', id: 'phBalance', header: 'Saldo update', cell: ({ row }) => <strong>{formatPhCurrency(row.original.total_saldo_ph)}</strong> },
    { accessorKey: 'total_amount_call', id: 'amountCall', header: 'Amount Call', cell: ({ row }) => officeAmountLink(row.original, 'amount_call', row.original.total_amount_call, 'Amount Call') },
    { accessorKey: 'total_promise_amount', id: 'promiseAmount', header: 'Nominal janji bayar', cell: ({ row }) => officeAmountLink(row.original, 'promises', row.original.total_promise_amount, 'Nominal janji bayar') },
    { accessorKey: 'visit_count', id: 'visits', header: 'Kunjungan', cell: ({ row }) => countFormatter.format(row.original.visit_count) },
  ]
  const summary = data?.summary
  const visitedAccountPercent = summary?.total_assigned_accounts
    ? Math.round((summary.visited_accounts / summary.total_assigned_accounts) * 100)
    : 0
  const kpiItems: VisitinKpiItem[] = [
    { id: 'visits-staff', label: 'Kunjungan / Petugas', value: `${countFormatter.format(summary?.visit_count || 0)} / ${countFormatter.format(summary?.employee_count || 0)}`, icon: <MapPin size={16} /> },
    { id: 'debtors', label: 'Debitur dikunjungi / rekening', value: `${countFormatter.format(summary?.visited_accounts || 0)} / ${countFormatter.format(summary?.total_assigned_accounts || 0)}`, description: `${visitedAccountPercent}% dikunjungi`, icon: <UsersRound size={16} /> },
    { id: 'promises', label: 'Nominal janji bayar', value: formatPhCurrency(summary?.total_promise_amount ?? null), valueSize: 'compact', description: employee !== 'all' ? 'Rekening petugas dipilih' : teamType === 'all' ? 'Task Force + DPK' : teamType === 'dpk' ? 'DPK' : 'Task Force saja', icon: <CalendarClock size={16} /> },
    { id: 'amount-call', label: 'Amount Call', value: summary?.total_amount_call == null ? '—' : formatPhCurrency(summary.total_amount_call), valueSize: 'compact', description: teamType === 'dpk' ? 'Rekening dalam daftar DPK' : teamType === 'all' ? 'Semua rekening DPK + Task Force' : 'Task Force termasuk belum mapping', icon: <Wallet size={16} /> },
    { id: 'saldo-ph', label: 'Sisa saldo PH', value: summary?.total_saldo_ph == null ? '—' : formatPhCurrency(summary.total_saldo_ph), valueSize: 'compact', description: <span className="ph-mapping-balance-description">Closing {formatPhCurrency(summary?.total_closing_saldo_ph ?? null)}</span>, icon: <WalletCards size={16} /> },
  ]
  const mappingToolbarLabel = <div className="credit-search"><Search size={16} /><Input value={search} onChange={(event) => { setSearch(event.target.value); resetPage() }} placeholder="Cari di semua kolom…" aria-label="Cari di semua kolom progres mapping" /></div>
  const promiseDateScopeToggle = <label className="ph-visit-promise-scope-toggle" title={promiseDateScope === 'all' ? 'Semua tanggal janji bayar' : 'Janji bayar bulan ini saja'}>
    <Checkbox checked={promiseDateScope === 'all'} onCheckedChange={(checked) => { setPromiseDateScope(checked === true ? 'all' : 'current_month'); resetPage() }} aria-label="Hitung semua PTP" />
    <span><strong>PTP</strong></span>
  </label>
  const mappingToolbarActions = <div className="collection-toolbar-actions">
    {promiseDateScopeToggle}
    <div className="ph-visit-promise-scope-actions">
      {canImportDpk && <Button type="button" variant="outline" size="icon" className="collection-toolbar-icon" aria-label="Impor daftar DPK dari Excel" title="Impor daftar DPK" onClick={() => { setDpkImportOpen(true); setDpkImportError(''); setDpkImportAccounts([]); setDpkImportFileName(''); if (dpkFileInput.current) dpkFileInput.current.value = '' }}><Upload size={15} /></Button>}
      <CollectionFiltersPopover
        offices={data?.offices || []}
        korwils={data?.korwils || []}
        korwilValue={korwil}
        officeValue={office}
        standardTrigger
        additionalActiveCount={filterCount}
        onKorwilChange={(value) => { setKorwil(value); resetPage() }}
        onOfficeChange={(value) => { setOffice(value); resetPage() }}
        onResetAdditional={resetFilters}
        filterItems={[
          { id: 'team-type', label: 'Tim pengelolaan', active: true, content: <FilterMenuSelect inline id="ph-mapping-team-type" ariaLabel="Filter tim pengelolaan" value={teamType} onValueChange={(value) => { setTeamType(value as 'all' | 'dpk' | 'task_force'); if (value !== teamType) setEmployee('all'); resetPage() }} options={[{ value: 'all', label: 'Semua' }, { value: 'dpk', label: 'DPK' }, { value: 'task_force', label: 'Tim Task Force' }]} /> },
          { id: 'employee', label: 'Pegawai', active: employee !== 'all', content: <FilterMenuSelect inline id="ph-mapping-employee" ariaLabel="Filter pegawai" value={employee} onValueChange={(value) => { setEmployee(value); resetPage() }} options={[{ value: 'all', label: 'Semua pegawai' }, ...employeeOptions.map((item) => ({ value: item.id, label: item.name }))]} /> },
          { id: 'mapping-status', label: 'Status mapping', active: mappingStatus !== 'all', content: <FilterMenuSelect inline id="ph-mapping-status" ariaLabel="Filter status mapping" value={mappingStatus} onValueChange={(value) => { setMappingStatus(value as 'all' | 'mapped' | 'unmapped'); resetPage() }} options={[{ value: 'all', label: 'Semua status' }, { value: 'mapped', label: 'Sudah mapping' }, { value: 'unmapped', label: 'Belum mapping' }]} /> },
          { id: 'snapshot', label: 'Tanggal snapshot', active: created !== defaultClosingDate || actualDate !== todayJakarta(), content: <div className="ph-snapshot-filter-group"><label className="ph-created-filter"><span>Closing</span><Input type="date" value={created} onChange={(event) => updateClosingDate(event.target.value)} /></label><label className="ph-created-filter"><span>Actual</span><Input type="date" min={dayAfter(created)} value={actualDate} onChange={(event) => updateActualDate(event.target.value)} /></label></div> },
          { id: 'page-size', label: 'Jumlah baris', active: pageSize !== '25', content: <FilterMenuSelect inline id="ph-mapping-page-size" ariaLabel="Jumlah baris" value={pageSize} onValueChange={(value) => { setPageSize(value); resetPage() }} options={[{ value: '25', label: '25 baris' }, { value: '50', label: '50 baris' }, { value: '100', label: '100 baris' }]} /> },
        ]}
      />
      {canExportMapping && <Button type="button" variant="outline" size="icon" className="collection-toolbar-icon" aria-label="Unduh progres mapping PH sebagai Excel" title="Unduh Excel (.xlsx)" onClick={() => void exportProgressExcel()} disabled={exporting || loading || Boolean(error)}>{exporting ? <FileSpreadsheet size={15} /> : <Download size={15} />}</Button>}
    </div>
  </div>
  async function exportProgressExcel() {
    if (exporting) return
    setExporting(true)
    try {
      const params = new URLSearchParams({
        action: 'collection_ph_mapping_progress_export',
        created,
        actual_date: actualDate,
        export_view: recapMode,
        mapping_status: mappingStatus,
        include_office_summary: recapMode === 'office' ? '1' : '0',
        promise_date_scope: promiseDateScope,
      })
      params.set('team_type', teamType)
      if (visitDateRange) params.set('visit_from', visitDateRange.from)
      if (search.trim()) params.set('q', search.trim())
      if (office !== 'all') params.set('kode_kantor', office)
      if (korwil !== 'all') params.set('korwil', korwil)
      if (employee !== 'all') params.set('employee_id', employee)
      const response = await fetch(`${basePath}/index.php?url=api/index&${params.toString()}`, {
        method: 'GET',
        credentials: 'include',
        headers: { Accept: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' },
      })
      const blob = await requireXlsxBlob(response, 'Ekspor progres mapping gagal dibuat.')
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = `progres-mapping-ph-${recapMode}-${created}.xlsx`
      document.body.append(anchor)
      anchor.click()
      anchor.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
      toast.success('File Excel progres mapping berhasil diunduh.')
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : 'Ekspor progres mapping gagal dibuat.')
    } finally {
      setExporting(false)
    }
  }

  async function confirmDeleteMapping() {
    if (!deleteTarget || deleting) return
    setDeleting(true)
    try {
      const result = await deletePhPicMappings(basePath, {
        employee_id: deleteTarget.employee_id,
        created,
        ...(office !== 'all' ? { kode_kantor: office } : {}),
        ...(korwil !== 'all' ? { korwil } : {}),
      })
      setDeleteTarget(null)
      setPage(1)
      setOfficePage(1)
      await queryClient.invalidateQueries({ queryKey: ['collection', 'ph-mapping-progress'] })
      toast.success(`${countFormatter.format(result.deleted_count)} rekening mapping dihapus.`)
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : 'Mapping PH gagal dihapus.')
    } finally {
      setDeleting(false)
    }
  }

  async function readDpkFile(file?: File) {
    setDpkImportFileName(file?.name || '')
    setDpkImportAccounts([])
    setDpkImportError('')
    if (!file) return
    try {
      setDpkImportAccounts(await parseCollectionPhDpkFile(file))
    } catch (reason) {
      setDpkImportError(reason instanceof Error ? reason.message : 'File DPK tidak dapat dibaca.')
    }
  }

  async function saveDpkFile() {
    if (!dpkImportAccounts.length || !dpkImportFileName || dpkImportSaving) return
    setDpkImportSaving(true)
    try {
      const result = await importPhDpkAccounts(basePath, {
        accounts: dpkImportAccounts,
        source_file_name: dpkImportFileName,
      })
      setTeamType('dpk')
      setDpkImportOpen(false)
      setDpkImportAccounts([])
      setDpkImportFileName('')
      setPage(1)
      setOfficePage(1)
      await queryClient.invalidateQueries({ queryKey: ['collection', 'ph-mapping-progress'] })
      toast.success(`${countFormatter.format(result.imported_count)} rekening DPK berhasil dimuat.`)
    } catch (reason) {
      setDpkImportError(reason instanceof Error ? reason.message : 'Daftar DPK gagal diimpor.')
    } finally {
      setDpkImportSaving(false)
    }
  }

  return <div className="page-stack ph-visit-recap-page ph-mapping-progress-page">
    <PageHeader title={collectionNavigationLabels.phMappingProgress} description={`${office !== 'all' ? data?.offices.find((item) => item.kode_kantor === office)?.nama_kantor || `Kantor ${office}` : korwil !== 'all' ? data?.korwils.find((item) => item.key === korwil)?.label || data?.scope.label : data?.scope.label || 'Cakupan akses akun'} · Closing ${formatPhDate(created)} · Actual ${formatPhDate(actualDate)}${recapMode === 'office' && data ? ` · Belum mapping ${countFormatter.format(data.unmapped_office_count)} cabang` : ''}`} />
    <div className="ph-mapping-view-controls">
      <div className="ph-mapping-recap-toggle" role="group" aria-label="Tampilan rekap">
        <Button type="button" size="sm" variant={recapMode === 'employee' ? 'secondary' : 'outline'} aria-pressed={recapMode === 'employee'} onClick={() => { setRecapMode('employee'); setPage(1) }}><UsersRound size={14} />Rekap pegawai</Button>
        <Button type="button" size="sm" variant={recapMode === 'office' ? 'secondary' : 'outline'} aria-pressed={recapMode === 'office'} onClick={() => { setRecapMode('office'); setOfficePage(1) }}><Building2 size={14} />Rekap kantor</Button>
      </div>
    </div>
    <VisitinKpis items={kpiItems} ariaLabel="Ringkasan progres mapping PH" columns={5} className="ph-visit-recap-kpis" />
    <Card className="panel-card ph-visit-recap-card">
      <CardContent className="ph-visit-recap-content ph-mapping-progress-table-content" aria-busy={loading}>
        {!loading && error && <PageStatus state="error" message={error} />}
        {!loading && !error && data?.amount_call && (!data.amount_call.available || data.amount_call.stale) && <div className="ph-amount-call-notice" role="status">{data.amount_call.message || 'Data Amount Call belum tersedia untuk tanggal yang dipilih.'}</div>}
        {!loading && !error && teamType !== 'task_force' && <div className="ph-amount-call-notice" role="status">DPK ditentukan dari daftar Excel, termasuk rekening yang belum dipetakan. Rekening DPK terpisah dari Tim Task Force.</div>}
        {loading ? <PageStatus state="loading" /> : !error && data && hasRecapRows ? recapMode === 'office' ? <>
          <VisitinTable
            ariaLabel="Rekap progres mapping PH per kantor"
            columns={officeColumns}
            data={visibleOfficeItems}
            variant="standard"
            className="ph-mapping-office-data-grid"
            toolbar={mappingToolbarLabel}
            dateFilter={{ getDate: () => actualDate, defaultPreset: 'month', server: true, value: visitDateRange, onChange: updateVisitDateRange }}
            toolbarAfterDate={mappingToolbarActions}
            externalFilterActive={filterCount > 0}
            onResetExternalFilters={resetFilters}
            headerIcons={{ code: Building2, office: Building2, employees: UsersRound, accounts: WalletCards, phBalance: WalletCards, amountCall: Wallet, promiseAmount: CalendarClock, visits: CalendarClock }}
            cellClassNames={{ employees: 'text-center', accounts: 'text-right', phBalance: 'text-right', amountCall: 'text-right', promiseAmount: 'text-right', visits: 'text-center' }}
            pagination={{ pageIndex: officePage - 1, pageSize: officePageSize, pageCount: officeTotalPages, totalRows: filteredOfficeItems.length, label: `Halaman ${officePage} dari ${officeTotalPages}`, statusText: `${countFormatter.format(filteredOfficeItems.length)} kantor`, pageSizeOptions: [25, 50, 100], onPageChange: (nextPage) => setOfficePage(nextPage + 1), onPageSizeChange: (nextSize) => { setPageSize(String(nextSize)); setOfficePage(1) } }}
            renderMobileRow={({ original: item }) => <article className="ph-visit-mobile-card ph-mapping-office-mobile-card"><div><strong>{item.nama_kantor || `Kantor ${item.kode_kantor}`}</strong><span>Kode {item.kode_kantor}</span></div><Badge variant="secondary">{countFormatter.format(item.employee_count)} pegawai</Badge><div className="ph-visit-mobile-values"><span>Nominatif PH (mapping / total)<strong>{countFormatter.format(item.mapped_account_count)} / {countFormatter.format(item.nominative_count)}</strong></span><span>Saldo update<strong>{formatPhCurrency(item.total_saldo_ph)}</strong></span><span>Amount Call{officeAmountLink(item, 'amount_call', item.total_amount_call, 'Amount Call')}</span><span>Nominal janji bayar{officeAmountLink(item, 'promises', item.total_promise_amount, 'Nominal janji bayar')}</span><span>Kunjungan<strong>{countFormatter.format(item.visit_count)}</strong></span></div></article>}
          />
        </> : <>
          <VisitinTable
            ariaLabel="Rekap progres mapping PH per pegawai"
            columns={employeeColumns}
            data={data.items}
            variant="standard"
            className="ph-mapping-data-grid"
            toolbar={mappingToolbarLabel}
            dateFilter={{ getDate: () => actualDate, defaultPreset: 'month', server: true, value: visitDateRange, onChange: updateVisitDateRange }}
            toolbarAfterDate={mappingToolbarActions}
            externalFilterActive={filterCount > 0}
            onResetExternalFilters={resetFilters}
            headerIcons={{ employee: UsersRound, office: Building2, accounts: WalletCards, visitedAccounts: UsersRound, visits: CalendarClock, amountCall: Wallet, promiseAmount: CalendarClock, phBalance: WalletCards, actions: UsersRound }}
            cellClassNames={{ accounts: 'text-center', visitedAccounts: 'text-center', visits: 'text-center', amountCall: 'text-right', promiseAmount: 'text-right', phBalance: 'text-right', actions: 'text-center' }}
            pagination={{ pageIndex: data.pagination.page - 1, pageSize: data.pagination.per_page, pageCount: Math.max(data.pagination.total_pages, 1), totalRows: data.pagination.total_rows, label: `Halaman ${data.pagination.page} dari ${Math.max(data.pagination.total_pages, 1)}`, statusText: `${countFormatter.format(data.pagination.total_rows)} baris rekap`, pageSizeOptions: [25, 50, 100], onPageChange: (nextPage) => setPage(nextPage + 1), onPageSizeChange: (nextSize) => { setPageSize(String(nextSize)); resetPage() } }}
            renderMobileRow={({ original: item }) => {
              if (isUnmappedTeamRow(item)) return <div className="ph-mapping-employee-mobile"><Link className="ph-mapping-employee-mobile-link" to={mappingBreakdownHref(item)}><div><strong>{item.team_type === 'dpk' ? 'Tim DPK' : 'Tim Task Force'}</strong><span>Belum mapping</span></div><Badge variant="secondary">{countFormatter.format(item.assigned_accounts)} rekening</Badge><small>{item.office_count === 1 ? item.office_names : `${countFormatter.format(item.office_count)} kantor`} · {countFormatter.format(item.visited_accounts)} debitur dikunjungi</small></Link><div className="ph-visit-mobile-values"><span>Amount Call{metricAmountLink(item, 'amount_call', item.total_amount_call, 'Amount Call')}</span><span>Nominal janji bayar{metricAmountLink(item, 'promises', item.total_promise_amount, 'Nominal janji bayar')}</span><span>Kunjungan<strong>{countFormatter.format(item.visit_count)}</strong></span><span>Sisa saldo PH<strong>{formatPhCurrency(item.total_saldo_ph)}</strong></span></div></div>
              const params = employeeDetailParams(item)
              return <div className="ph-mapping-employee-mobile"><div className="ph-mapping-employee-mobile-link"><Link className="ph-mapping-employee-mobile-name" to={`/hapus-buku/progres-mapping/${encodeURIComponent(item.employee_id)}?${params}`}><strong>{item.employee_name}</strong><span>{item.employee_id} · {item.employee_job_position || 'Pegawai'}{item.team_type === 'dpk' ? ' · Tim DPK' : ''}</span></Link><small>{item.office_count === 1 ? item.office_names : `${countFormatter.format(item.office_count)} kantor`}</small><div className="ph-mapping-mobile-metrics"><Link to={employeeMetricHref(item, 'accounts')}><span>Rekening</span><strong>{countFormatter.format(item.assigned_accounts)}</strong></Link><Link to={employeeMetricHref(item, 'visited')}><span>Debitur dikunjungi</span><strong>{countFormatter.format(item.visited_accounts)}</strong></Link><Link to={employeeMetricHref(item, 'visits')}><span>Kunjungan</span><strong>{countFormatter.format(item.visit_count)}</strong></Link></div><div className="ph-visit-mobile-values"><span>Amount Call{metricAmountLink(item, 'amount_call', item.total_amount_call, 'Amount Call')}</span><span>Nominal janji bayar{metricAmountLink(item, 'promises', item.total_promise_amount, 'Nominal janji bayar')}</span><span>Sisa saldo PH<strong>{formatPhCurrency(item.total_saldo_ph)}</strong></span></div></div><div className="ph-mapping-employee-mobile-actions"><Button asChild variant="ghost" size="icon-sm" aria-label={`Lihat rekening mapping ${item.employee_name}`}><Link to={`/hapus-buku/progres-mapping/${encodeURIComponent(item.employee_id)}?${params}`}><ArrowRight size={15} /></Link></Button>{canDeleteMapping && <Button type="button" variant="ghost" size="icon-sm" aria-label={`Hapus mapping ${item.employee_name}`} onClick={() => setDeleteTarget(item)}><Trash2 size={15} /></Button>}</div></div>
            }}
          />
        </> : !error && <PageStatus state="empty" message={recapMode === 'office' ? 'Belum ada data kantor untuk filter ini.' : 'Coba ubah filter kantor, pegawai, atau tanggal snapshot.'} />}
      </CardContent>
    </Card>
    <Dialog open={Boolean(deleteTarget)} onOpenChange={(open) => { if (!open && !deleting) setDeleteTarget(null) }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Hapus mapping pegawai?</DialogTitle>
          <DialogDescription>
            Hingga {countFormatter.format(deleteTarget?.assigned_accounts || 0)} rekening milik {deleteTarget?.employee_name || 'pegawai ini'} akan dilepas dari mapping snapshot Closing {formatPhDate(created)} sesuai cakupan kantor dan filter yang sedang dipilih. Riwayat kunjungan tetap tersimpan.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button type="button" variant="outline" disabled={deleting} onClick={() => setDeleteTarget(null)}>Batal</Button>
          <Button type="button" variant="destructive" disabled={deleting} onClick={() => void confirmDeleteMapping()}>
            {deleting ? 'Menghapus…' : 'Hapus mapping'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
    <input
      ref={dpkFileInput}
      type="file"
      accept=".xlsx,.csv"
      className="sr-only"
      onChange={(event) => void readDpkFile(event.target.files?.[0])}
      aria-label="Pilih workbook daftar DPK"
    />
    <Dialog open={dpkImportOpen} onOpenChange={(open) => { if (!dpkImportSaving) setDpkImportOpen(open) }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Impor daftar DPK</DialogTitle>
          <DialogDescription>Unggah workbook daftar rekening DPK. File harus memuat nomor rekening 12 digit di kolom pertama.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <Button type="button" variant="outline" className="w-full" onClick={() => dpkFileInput.current?.click()}>
            <FileSpreadsheet size={16} /> Pilih Excel / CSV
          </Button>
          {dpkImportFileName && <div className="rounded-md border p-3 text-sm">{dpkImportFileName}{dpkImportAccounts.length > 0 ? ` · ${countFormatter.format(dpkImportAccounts.length)} rekening siap dimuat` : ''}</div>}
          {dpkImportError && <div className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive" role="alert">{dpkImportError}</div>}
          <div className="rounded-md bg-muted p-3 text-sm text-muted-foreground">Daftar DPK saat ini akan diganti setelah impor. Atur cakupan DPK melalui Filter → Tim pengelolaan.</div>
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" disabled={dpkImportSaving} onClick={() => setDpkImportOpen(false)}>Batal</Button>
          <Button type="button" disabled={dpkImportSaving || dpkImportAccounts.length === 0} onClick={() => void saveDpkFile()}>
            {dpkImportSaving ? 'Mengimpor…' : `Impor DPK · ${countFormatter.format(dpkImportAccounts.length)}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </div>
}

export function CollectionPhMappingAccountsPage() {
  const basePath = (appContext?.basePath || '').replace(/\/$/, '')
  const { employeeId = '' } = useParams()
  const [searchParams] = useSearchParams()
  const snapshot = useSnapshotParams(searchParams)
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState('25')
  const [office, setOffice] = useState(snapshot.office)
  const [korwil, setKorwil] = useState(snapshot.korwil)
  const metric = searchParams.get('mapping_metric') || 'accounts'
  const teamTypeParam = searchParams.get('team_type')
  const detailTeamType = teamTypeParam === 'all' || teamTypeParam === 'dpk' || teamTypeParam === 'task_force' ? teamTypeParam : 'task_force'
  const visitFrom = searchParams.get('visit_from') || dayAfter(snapshot.created)

  const accountsQuery = useQuery({
    queryKey: ['collection', 'ph-mapping-accounts', basePath, employeeId, detailTeamType, snapshot.created, snapshot.actualDate, visitFrom, metric, page, pageSize, search, office, korwil],
    queryFn: ({ signal }) => {
    const params = new URLSearchParams({ employee_id: employeeId, created: snapshot.created, actual_date: snapshot.actualDate, page: String(page), per_page: pageSize })
    params.set('team_type', detailTeamType)
    params.set('range_start', visitFrom)
    if (metric === 'visited' || metric === 'visits') params.set('visit_frequency', 'visited')
    if (metric === 'amount_call') params.set('payment_status', 'paid')
    if (metric === 'promises') {
      params.set('promise_only', '1')
      params.set('promise_scope', searchParams.get('promise_scope') || 'all')
    }
    if (metric === 'visits') {
      params.set('sort_by', 'visit_frequency')
      params.set('sort_dir', 'desc')
    }
    if (search.trim()) params.set('q', search.trim())
    if (office !== 'all') params.set('kode_kantor', office)
    if (korwil !== 'all') params.set('korwil', korwil)
      return loadPhMappingAccounts(basePath, params, signal)
    },
    placeholderData: keepPreviousData,
  })
  const data = accountsQuery.data ?? null
  const loading = accountsQuery.isPending
  const error = accountsQuery.error instanceof Error ? accountsQuery.error.message : ''

  const employeeName = searchParams.get('employee_name') || data?.items[0]?.pic_employee_name || employeeId
  const metricLabel = metric === 'visited' ? 'Debitur yang dikunjungi' : metric === 'visits' ? 'Rekening dengan kunjungan (urut jumlah kunjungan)' : metric === 'amount_call' ? 'Rekening dengan pembayaran' : metric === 'promises' ? 'Rekening dengan janji bayar' : 'Semua rekening yang dipetakan'
  const canOpenAccountDetail = appContext?.menuAccess?.collection?.['hapus-buku'] !== false
  const backParams = new URLSearchParams({ created: snapshot.created, actual_date: snapshot.actualDate })
  backParams.set('team_type', detailTeamType)
  backParams.set('visit_from', visitFrom)
  if (office !== 'all') backParams.set('kode_kantor', office)
  if (korwil !== 'all') backParams.set('korwil', korwil)
  const activeFilters = Number(pageSize !== '25') + Number(search !== '')
  const resetDetailFilters = () => { setSearch(''); setPageSize('25'); setPage(1) }

  return <div className="page-stack ph-visit-recap-page ph-mapping-progress-page">
    <PageHeader
      className="ph-mapping-heading ph-mapping-detail-heading"
      eyebrow={<div className="overline"><MapPin size={13} /> Progres mapping PH</div>}
      title={employeeName}
      description={`${employeeId} · ${metricLabel} · Closing ${formatPhDate(snapshot.created)} · Actual ${formatPhDate(snapshot.actualDate)}`}
      actions={<Button asChild variant="outline"><Link to={`/hapus-buku/progres-mapping?${backParams}`}><ArrowLeft size={15} /> Kembali ke progres</Link></Button>}
    />
    <Card className="panel-card ph-visit-recap-card">
      <CardContent className="ph-visit-recap-content" aria-busy={loading}>
        <div className="ph-visit-recap-toolbar">
          <div className="ph-mapping-filter-summary"><Badge variant="outline">{office !== 'all' ? data?.offices.find((item) => item.kode_kantor === office)?.nama_kantor || `Kantor ${office}` : korwil !== 'all' ? data?.korwils.find((item) => item.key === korwil)?.label || data?.scope.label : data?.scope.label || 'Cakupan akses akun'}</Badge><Badge variant="secondary">{metricLabel}</Badge><span>{data ? `${countFormatter.format(data.summary.total_accounts)} rekening` : 'Rekening terpetakan'}</span></div>
          <div className="ph-mapping-detail-actions"><Input className="ph-mapping-search" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1) }} placeholder="Cari nama atau nomor rekening" aria-label="Cari rekening mapping" /><CollectionFiltersPopover offices={data?.offices || []} korwils={data?.korwils || []} korwilValue={korwil} officeValue={office} additionalActiveCount={activeFilters} onKorwilChange={(value) => { setKorwil(value); setPage(1) }} onOfficeChange={(value) => { setOffice(value); setPage(1) }} onResetAdditional={resetDetailFilters}><div className="collection-office-filter-field"><Label htmlFor="ph-mapping-detail-page-size">Jumlah baris</Label><FilterMenuSelect id="ph-mapping-detail-page-size" ariaLabel="Jumlah baris" value={pageSize} onValueChange={(value) => { setPageSize(value); setPage(1) }} options={[{ value: '25', label: '25 baris' }, { value: '50', label: '50 baris' }, { value: '100', label: '100 baris' }]} /></div></CollectionFiltersPopover></div>
        </div>
        {!loading && error && <PageStatus state="error" message={error} />}
        {loading ? <PageStatus state="loading" /> : !error && data?.items.length ? <>
          <div className="table-keyboard-scroll ph-visit-table-wrap ph-mapping-table-wrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset" role="region" aria-label="Tabel rekening mapping. Gunakan tombol panah untuk menggeser isi tabel." tabIndex={0} onKeyDown={handleTableArrowKey}><table className="ph-visit-table ph-mapping-account-table"><thead><tr><th>Debitur / rekening</th><th>Kantor</th><th>Saldo hapus buku</th><th>Amount Collect</th><th>Nominal janji bayar</th><th>Sisa saldo PH</th><th>Kunjungan</th><th>Terakhir dikunjungi</th><th>Catatan kunjungan terakhir</th><th /></tr></thead><tbody>{data.items.map((account) => <tr key={`${account.kode_kantor}-${account.nomor_rekening}`}>
            <td>{canOpenAccountDetail ? <Link className="ph-mapping-employee-link" to={accountHref(account.nomor_rekening, new URLSearchParams({ created: snapshot.created, actual_date: snapshot.actualDate }).toString())}><strong>{account.nama_nasabah || 'Nama debitur tidak tersedia'}</strong><small>{account.nomor_rekening}</small><small className="ph-visit-secondary">{account.alamat || [account.desa, account.kecamatan, account.kabupaten_kota].filter(Boolean).join(', ') || 'Alamat belum tersedia'}</small></Link> : <span className="ph-mapping-employee-link"><strong>{account.nama_nasabah || 'Nama debitur tidak tersedia'}</strong><small>{account.nomor_rekening}</small><small className="ph-visit-secondary">{account.alamat || [account.desa, account.kecamatan, account.kabupaten_kota].filter(Boolean).join(', ') || 'Alamat belum tersedia'}</small></span>}</td>
            <td>{account.kode_kantor || '—'}{account.nama_kantor ? <small>{account.nama_kantor}</small> : null}</td>
            <td>{formatPhCurrency(account.saldo_hapus_buku)}</td><td><strong>{formatPhCurrency(account.amount_call ?? null)}</strong></td><td><strong>{formatPhCurrency(account.last_promise_amount ?? null)}</strong>{account.last_promise_at ? <small className="ph-mapping-promise-date">Janji: {formatPhDate(account.last_promise_at.slice(0, 10))}</small> : null}</td><td>{formatPhCurrency(account.saldo_ph)}</td>
            <td>{countFormatter.format(account.visit_frequency || 0)}{account.last_visit_status ? <small>{account.last_visit_status === 'contacted' ? 'Ditemui' : 'Belum ditemui'}</small> : null}</td>
            <td>{account.last_visit_at ? formatPhDate(account.last_visit_at.slice(0, 10)) : '—'}</td>
            <td><span className="ph-mapping-last-note" title={account.last_visit_note || undefined}>{account.last_visit_note || '—'}</span></td>
            <td>{canOpenAccountDetail && <Button asChild variant="ghost" size="icon-sm" aria-label={`Buka detail ${account.nama_nasabah || account.nomor_rekening}`}><Link to={accountHref(account.nomor_rekening, new URLSearchParams({ created: snapshot.created, actual_date: snapshot.actualDate }).toString())}><ArrowRight size={15} /></Link></Button>}</td>
          </tr>)}</tbody></table></div>
          <div className="ph-visit-mobile-list">{data.items.map((account) => {
            const address = account.alamat || [account.desa, account.kecamatan, account.kabupaten_kota].filter(Boolean).join(', ') || 'Alamat belum tersedia'
            const content = <><div><strong>{account.nama_nasabah || 'Nama debitur tidak tersedia'}</strong><span>{account.nomor_rekening} · {account.kode_kantor}</span></div><Badge variant="secondary">{countFormatter.format(account.visit_frequency || 0)} kunjungan</Badge><small>{account.nama_kantor || 'Kantor'} · {account.last_visit_at ? `Terakhir ${formatPhDate(account.last_visit_at.slice(0, 10))}` : 'Belum dikunjungi'}</small><small className="ph-visit-mobile-note">{address}</small><div className="ph-visit-mobile-values"><span>Saldo hapus buku<strong>{formatPhCurrency(account.saldo_hapus_buku)}</strong></span><span>Amount Collect<strong>{formatPhCurrency(account.amount_call ?? null)}</strong></span><span>Nominal janji bayar<strong>{formatPhCurrency(account.last_promise_amount ?? null)}</strong>{account.last_promise_at ? <small>Janji {formatPhDate(account.last_promise_at.slice(0, 10))}</small> : null}</span><span>Catatan kunjungan terakhir<strong className="ph-mapping-mobile-note">{account.last_visit_note || '—'}</strong></span></div></>
            const key = `${account.kode_kantor}-${account.nomor_rekening}`
            return canOpenAccountDetail
              ? <Link className="ph-visit-mobile-card" key={key} to={accountHref(account.nomor_rekening, new URLSearchParams({ created: snapshot.created, actual_date: snapshot.actualDate }).toString())}>{content}</Link>
              : <div className="ph-visit-mobile-card" key={key}>{content}</div>
          })}</div>
          <MappingPagination page={data.pagination.page} totalPages={data.pagination.total_pages} onPageChange={setPage} />
        </> : !error && <PageStatus state="empty" message="Belum ada rekening mapping yang cocok dengan filter ini." />}
      </CardContent>
    </Card>
  </div>
}

function MappingPagination({ page, totalPages, onPageChange }: { page: number; totalPages: number; onPageChange: (page: number) => void }) {
  return <div className="ph-visit-pagination"><span>Halaman {page} dari {totalPages}</span><div><Button type="button" variant="outline" size="sm" disabled={page <= 1} onClick={() => onPageChange(page - 1)}>Sebelumnya</Button><Button type="button" variant="outline" size="sm" disabled={page >= totalPages} onClick={() => onPageChange(page + 1)}>Berikutnya</Button></div></div>
}
