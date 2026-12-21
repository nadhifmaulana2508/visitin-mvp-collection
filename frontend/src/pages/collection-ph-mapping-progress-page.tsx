import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { ArrowLeft, ArrowRight, Building2, CalendarClock, Download, Eye, EyeOff, FileSpreadsheet, MapPin, Search, Trash2, UsersRound, Wallet, WalletCards } from 'lucide-react'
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
import { appContext } from '@/lib/app-context'
import { formatPhCurrency, formatPhDate } from '@/lib/collection-ph-api'
import { deletePhPicMappings, loadPhMappingAccounts, loadPhMappingProgress, type PhMappingOfficeItem, type PhMappingProgressItem } from '@/lib/collection-ph-mapping-api'
import { requireXlsxBlob } from '@/lib/xlsx-download'

const countFormatter = new Intl.NumberFormat('id-ID')
const defaultClosingDate = '2026-11-30'
const todayJakarta = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date())
const dayAfter = (value: string) => {
  const [year, month, day] = value.split('-').map(Number)
  if (!year || !month || !day) return ''
  return new Date(Date.UTC(year, month - 1, day + 1)).toISOString().slice(0, 10)
}
const accountHref = (account: string, query: string) => `/collection/hapus-buku/${encodeURIComponent(account)}${query ? `?${query}` : ''}`

function Metric({ label, value, icon }: { label: string; value: string; icon: ReactNode }) {
  return <Card className="summary-mini"><CardContent><span className="summary-mini-icon">{icon}</span><span className="summary-mini-label">{label}</span><strong>{value}</strong></CardContent></Card>
}

function PageStatus({ state, message }: { state: 'loading' | 'error' | 'empty'; message?: string }) {
  return <div className="ph-visit-empty" role={state === 'error' ? 'alert' : 'status'}>
    {state === 'loading' ? <span className="ph-loading-pulse" /> : <Search size={19} />}
    <strong>{state === 'loading' ? 'Memuat data progres…' : state === 'empty' ? 'Belum ada rekening yang dipetakan' : 'Data progres tidak dapat dimuat'}</strong>
    {message && <p>{message}</p>}
  </div>
}

function OfficeRecapTable({ items }: { items: PhMappingOfficeItem[] }) {
  return <>
    <div className="ph-visit-table-wrap ph-mapping-table-wrap">
      <table className="ph-visit-table ph-mapping-office-table">
        <thead><tr><th>Kode</th><th>Nama kantor</th><th>Pegawai</th><th>Nominatif PH (mapping / total)</th><th>Saldo update</th><th>Amount Collect</th><th>Nominal janji bayar</th><th>Kunjungan</th></tr></thead>
        <tbody>{items.map((item) => <tr key={item.kode_kantor}>
          <td>{item.kode_kantor}</td>
          <td><strong>{item.nama_kantor || `Kantor ${item.kode_kantor}`}</strong></td>
          <td>{countFormatter.format(item.employee_count)}</td>
          <td><strong>{countFormatter.format(item.mapped_account_count)} / {countFormatter.format(item.nominative_count)}</strong></td>
          <td><strong>{formatPhCurrency(item.total_saldo_ph)}</strong></td>
          <td><strong>{formatPhCurrency(item.total_amount_call)}</strong></td>
          <td><strong>{formatPhCurrency(item.total_promise_amount)}</strong></td>
          <td>{countFormatter.format(item.visit_count)}</td>
        </tr>)}</tbody>
      </table>
    </div>
    <div className="ph-visit-mobile-list ph-mapping-office-mobile-list">
      {items.map((item) => <article className="ph-visit-mobile-card" key={item.kode_kantor}>
        <div><strong>{item.nama_kantor || `Kantor ${item.kode_kantor}`}</strong><span>Kode {item.kode_kantor}</span></div>
        <Badge variant="secondary">{countFormatter.format(item.employee_count)} pegawai</Badge>
        <div className="ph-visit-mobile-values">
          <span>Nominatif PH (mapping / total)<strong>{countFormatter.format(item.mapped_account_count)} / {countFormatter.format(item.nominative_count)}</strong></span>
          <span>Saldo update<strong>{formatPhCurrency(item.total_saldo_ph)}</strong></span>
          <span>Amount Collect<strong>{formatPhCurrency(item.total_amount_call)}</strong></span>
          <span>Nominal janji bayar<strong>{formatPhCurrency(item.total_promise_amount)}</strong></span>
          <span>Kunjungan<strong>{countFormatter.format(item.visit_count)}</strong></span>
        </div>
      </article>)}
    </div>
  </>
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
  const [summaryVisible, setSummaryVisible] = useState(true)
  const [recapMode, setRecapMode] = useState<'employee' | 'office'>(searchParams.get('recap_mode') === 'office' ? 'office' : 'employee')
  const [officePage, setOfficePage] = useState(initialPage)
  const canDeleteMapping = appContext?.canManageRbac === true || appContext?.phMappingActions?.canDelete === true
  const canExportMapping = appContext?.canManageRbac === true || appContext?.phMappingActions?.canExport === true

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
    setOrDelete('mapping_status', mappingStatus, 'all')
    setOrDelete('page_size', pageSize, '25')
    setOrDelete('recap_mode', recapMode, 'employee')
    setOrDelete('page', String(recapMode === 'office' ? officePage : page), '1')
    const currentQuery = searchParams.toString()
    if (params.toString() !== currentQuery) setSearchParams(params, { replace: true })
  }, [created, actualDate, office, korwil, employee, mappingStatus, pageSize, page, recapMode, officePage, searchParams, setSearchParams])

  const progressQuery = useQuery({
    queryKey: ['collection', 'ph-mapping-progress', basePath, created, actualDate, page, pageSize, office, korwil, employee, recapMode],
    queryFn: ({ signal }) => {
    const params = new URLSearchParams({ created, actual_date: actualDate, page: String(page), per_page: pageSize })
    params.set('include_office_summary', recapMode === 'office' ? '1' : '0')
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
  const filterCount = Number(created !== defaultClosingDate) + Number(actualDate !== todayJakarta()) + Number(employee !== 'all') + Number(recapMode === 'office' && mappingStatus !== 'all') + Number(pageSize !== '25')
  const resetFilters = () => {
    setCreated(defaultClosingDate)
    setActualDate(todayJakarta())
    setEmployee('all')
    setMappingStatus('all')
    setPageSize('25')
    setPage(1)
    setOfficePage(1)
  }
  const resetPage = () => { setPage(1); setOfficePage(1) }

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
      })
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

  return <div className="page-stack ph-visit-recap-page ph-mapping-progress-page">
    <PageHeader title={collectionNavigationLabels.phMappingProgress} />
    <div className="ph-mapping-view-controls">
      <div className="ph-mapping-recap-toggle" role="group" aria-label="Tampilan rekap">
        <Button type="button" size="sm" variant={recapMode === 'employee' ? 'secondary' : 'outline'} aria-pressed={recapMode === 'employee'} onClick={() => { setRecapMode('employee'); setPage(1) }}><UsersRound size={14} />Rekap pegawai</Button>
        <Button type="button" size="sm" variant={recapMode === 'office' ? 'secondary' : 'outline'} aria-pressed={recapMode === 'office'} onClick={() => { setRecapMode('office'); setOfficePage(1) }}><Building2 size={14} />Rekap kantor</Button>
      </div>
    </div>
    {summaryVisible && <div className="ph-visit-recap-summary ph-mapping-summary">
      <Metric label="Pegawai / rekening dipetakan" value={`${countFormatter.format(data?.summary.employee_count || 0)} / ${countFormatter.format(data?.summary.total_assigned_accounts || 0)}`} icon={<UsersRound size={15} />} />
      <Metric label="Sisa saldo PH" value={formatPhCurrency(data?.summary.total_saldo_ph ?? null)} icon={<WalletCards size={15} />} />
      <Metric label="Amount Collect" value={formatPhCurrency(data?.summary.total_amount_call ?? null)} icon={<Wallet size={15} />} />
      <Metric label="Debitur / kunjungan" value={`${countFormatter.format(data?.summary.visited_accounts || 0)} / ${countFormatter.format(data?.summary.visit_count || 0)}`} icon={<CalendarClock size={15} />} />
    </div>}
    <Card className="panel-card ph-visit-recap-card">
      <CardContent className="ph-visit-recap-content" aria-busy={loading}>
        <div className="ph-visit-recap-toolbar">
          <div className="ph-mapping-filter-summary"><Badge variant="outline">{office !== 'all' ? data?.offices.find((item) => item.kode_kantor === office)?.nama_kantor || `Kantor ${office}` : korwil !== 'all' ? data?.korwils.find((item) => item.key === korwil)?.label || data?.scope.label : data?.scope.label || 'Cakupan akses akun'}</Badge><span>Closing {formatPhDate(created)} · Actual {formatPhDate(actualDate)}</span>{recapMode === 'office' && !loading && !error && data && <Badge variant="outline">Belum mapping: {countFormatter.format(data.unmapped_office_count)} cabang</Badge>}</div>
          <div className="ph-mapping-toolbar-actions">
            {canExportMapping && <Button type="button" size="sm" variant="outline" onClick={() => void exportProgressExcel()} disabled={exporting || loading || Boolean(error)}>
              {exporting ? <FileSpreadsheet size={14} /> : <Download size={14} />}{exporting ? 'Menyiapkan Excel…' : 'Ekspor Excel'}
            </Button>}
            <Button type="button" size="sm" variant="outline" className="ph-mapping-summary-toggle" aria-expanded={summaryVisible} onClick={() => setSummaryVisible((visible) => !visible)}>
              {summaryVisible ? <EyeOff size={14} /> : <Eye size={14} />}{summaryVisible ? 'Sembunyikan ringkasan' : 'Tampilkan ringkasan'}
            </Button>
            <CollectionFiltersPopover
              offices={data?.offices || []}
              korwils={data?.korwils || []}
              korwilValue={korwil}
              officeValue={office}
              panelClassName="ph-mapping-filter-panel"
              additionalActiveCount={filterCount}
              onKorwilChange={(value) => { setKorwil(value); resetPage() }}
              onOfficeChange={(value) => { setOffice(value); resetPage() }}
              onResetAdditional={resetFilters}
            >
              <div className="collection-office-filter-field"><Label htmlFor="ph-mapping-employee">Pegawai</Label><FilterMenuSelect id="ph-mapping-employee" ariaLabel="Filter pegawai" value={employee} onValueChange={(value) => { setEmployee(value); resetPage() }} options={[{ value: 'all', label: 'Semua pegawai' }, ...employeeOptions.map((item) => ({ value: item.id, label: item.name }))]} /></div>
              {recapMode === 'office' && <div className="collection-office-filter-field"><Label htmlFor="ph-mapping-status">Status mapping cabang</Label><FilterMenuSelect id="ph-mapping-status" ariaLabel="Filter cabang berdasarkan status mapping" value={mappingStatus} onValueChange={(value) => { setMappingStatus(value as 'all' | 'mapped' | 'unmapped'); setOfficePage(1) }} options={[{ value: 'all', label: 'Semua cabang' }, { value: 'mapped', label: 'Sudah mapping' }, { value: 'unmapped', label: 'Belum mapping' }]} /></div>}
              <div className="collection-office-filter-field"><Label htmlFor="ph-mapping-closing">Tanggal Closing</Label><Input id="ph-mapping-closing" type="date" value={created} onChange={(event) => { const value = event.target.value; setCreated(value); if (actualDate <= value) setActualDate(dayAfter(value)); resetPage() }} /></div>
              <div className="collection-office-filter-field"><Label htmlFor="ph-mapping-actual">Tanggal Actual</Label><Input id="ph-mapping-actual" type="date" min={dayAfter(created)} value={actualDate} onChange={(event) => { setActualDate(event.target.value); resetPage() }} /></div>
              <div className="collection-office-filter-field"><Label htmlFor="ph-mapping-page-size">Jumlah baris</Label><FilterMenuSelect id="ph-mapping-page-size" ariaLabel="Jumlah baris" value={pageSize} onValueChange={(value) => { setPageSize(value); resetPage() }} options={[{ value: '25', label: '25 baris' }, { value: '50', label: '50 baris' }, { value: '100', label: '100 baris' }]} /></div>
            </CollectionFiltersPopover>
          </div>
        </div>
        {!loading && error && <PageStatus state="error" message={error} />}
        {!loading && !error && data?.amount_call && (!data.amount_call.available || data.amount_call.stale) && <div className="ph-amount-call-notice" role="status">{data.amount_call.message || 'Data Amount Collect belum tersedia untuk tanggal yang dipilih.'}</div>}
        {loading ? <PageStatus state="loading" /> : !error && data && hasRecapRows ? recapMode === 'office' ? <>
          <OfficeRecapTable items={visibleOfficeItems} />
          <MappingPagination page={officePage} totalPages={officeTotalPages} onPageChange={setOfficePage} />
        </> : <>
          <div className="ph-visit-table-wrap ph-mapping-table-wrap"><table className="ph-visit-table ph-mapping-table"><thead><tr><th>Pegawai</th><th>Kantor</th><th>Rekening dipetakan</th><th>Debitur dikunjungi</th><th>Kunjungan</th><th>Amount Collect</th><th>Nominal janji bayar</th><th>Sisa saldo PH</th><th /></tr></thead><tbody>{data.items.map((item) => {
            const detailParams = new URLSearchParams({ created, actual_date: actualDate, employee_name: item.employee_name })
            if (office !== 'all') detailParams.set('kode_kantor', office)
            if (korwil !== 'all') detailParams.set('korwil', korwil)
            return <tr key={item.employee_id}><td><Link className="ph-mapping-employee-link" to={`/collection/hapus-buku/progres-mapping/${encodeURIComponent(item.employee_id)}?${detailParams}`}><strong>{item.employee_name}</strong><small>{item.employee_id}{item.employee_job_position ? ` · ${item.employee_job_position}` : ''}</small></Link></td><td>{item.office_count === 1 ? item.office_names : `${countFormatter.format(item.office_count)} kantor`}</td><td>{countFormatter.format(item.assigned_accounts)}</td><td>{countFormatter.format(item.visited_accounts)}</td><td>{countFormatter.format(item.visit_count)}</td><td><strong>{formatPhCurrency(item.total_amount_call)}</strong></td><td><strong>{formatPhCurrency(item.total_promise_amount)}</strong></td><td>{formatPhCurrency(item.total_saldo_ph)}</td><td><div className="inline-flex items-center gap-1"><Button asChild variant="ghost" size="icon-sm" aria-label={`Lihat rekening mapping ${item.employee_name}`}><Link to={`/collection/hapus-buku/progres-mapping/${encodeURIComponent(item.employee_id)}?${detailParams}`}><ArrowRight size={15} /></Link></Button>{canDeleteMapping && <Button type="button" variant="ghost" size="icon-sm" aria-label={`Hapus mapping ${item.employee_name}`} onClick={() => setDeleteTarget(item)}><Trash2 size={15} /></Button>}</div></td></tr>
          })}</tbody></table></div>
          <div className="ph-visit-mobile-list">{data.items.map((item) => {
            const detailParams = new URLSearchParams({ created, actual_date: actualDate, employee_name: item.employee_name })
            if (office !== 'all') detailParams.set('kode_kantor', office)
            if (korwil !== 'all') detailParams.set('korwil', korwil)
            return <div className="flex items-stretch gap-2" key={item.employee_id}><Link to={`/collection/hapus-buku/progres-mapping/${encodeURIComponent(item.employee_id)}?${detailParams}`} className="ph-visit-mobile-card min-w-0 flex-1"><div><strong>{item.employee_name}</strong><span>{item.employee_id} · {item.employee_job_position || 'Pegawai'}</span></div><Badge variant="secondary">{countFormatter.format(item.assigned_accounts)} rekening</Badge><small>{item.office_count === 1 ? item.office_names : `${countFormatter.format(item.office_count)} kantor`} · {countFormatter.format(item.visited_accounts)} debitur dikunjungi</small><div className="ph-visit-mobile-values"><span>Amount Collect<strong>{formatPhCurrency(item.total_amount_call)}</strong></span><span>Nominal janji bayar<strong>{formatPhCurrency(item.total_promise_amount)}</strong></span><span>Kunjungan<strong>{countFormatter.format(item.visit_count)}</strong></span></div></Link>{canDeleteMapping && <Button type="button" variant="outline" size="icon" className="shrink-0 self-center" aria-label={`Hapus mapping ${item.employee_name}`} onClick={() => setDeleteTarget(item)}><Trash2 size={15} /></Button>}</div>
          })}</div>
          <MappingPagination page={data.pagination.page} totalPages={data.pagination.total_pages} onPageChange={setPage} />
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

  const accountsQuery = useQuery({
    queryKey: ['collection', 'ph-mapping-accounts', basePath, employeeId, snapshot.created, snapshot.actualDate, page, pageSize, search, office, korwil],
    queryFn: ({ signal }) => {
    const params = new URLSearchParams({ employee_id: employeeId, created: snapshot.created, actual_date: snapshot.actualDate, page: String(page), per_page: pageSize })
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
  const canOpenAccountDetail = appContext?.menuAccess?.collection?.['hapus-buku'] !== false
  const backParams = new URLSearchParams({ created: snapshot.created, actual_date: snapshot.actualDate })
  if (office !== 'all') backParams.set('kode_kantor', office)
  if (korwil !== 'all') backParams.set('korwil', korwil)
  const activeFilters = Number(pageSize !== '25') + Number(search !== '')
  const resetDetailFilters = () => { setSearch(''); setPageSize('25'); setPage(1) }

  return <div className="page-stack ph-visit-recap-page ph-mapping-progress-page">
    <PageHeader
      className="ph-mapping-heading ph-mapping-detail-heading"
      eyebrow={<div className="overline"><MapPin size={13} /> Progres mapping PH</div>}
      title={employeeName}
      description={`${employeeId} · Rekening PH yang dipetakan · Closing ${formatPhDate(snapshot.created)} · Actual ${formatPhDate(snapshot.actualDate)}`}
      actions={<Button asChild variant="outline"><Link to={`/collection/hapus-buku/progres-mapping?${backParams}`}><ArrowLeft size={15} /> Kembali ke progres</Link></Button>}
    />
    <Card className="panel-card ph-visit-recap-card">
      <CardContent className="ph-visit-recap-content" aria-busy={loading}>
        <div className="ph-visit-recap-toolbar">
          <div className="ph-mapping-filter-summary"><Badge variant="outline">{office !== 'all' ? data?.offices.find((item) => item.kode_kantor === office)?.nama_kantor || `Kantor ${office}` : korwil !== 'all' ? data?.korwils.find((item) => item.key === korwil)?.label || data?.scope.label : data?.scope.label || 'Cakupan akses akun'}</Badge><span>{data ? `${countFormatter.format(data.summary.total_accounts)} rekening` : 'Rekening terpetakan'}</span></div>
          <div className="ph-mapping-detail-actions"><Input className="ph-mapping-search" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1) }} placeholder="Cari nama atau nomor rekening" aria-label="Cari rekening mapping" /><CollectionFiltersPopover offices={data?.offices || []} korwils={data?.korwils || []} korwilValue={korwil} officeValue={office} additionalActiveCount={activeFilters} onKorwilChange={(value) => { setKorwil(value); setPage(1) }} onOfficeChange={(value) => { setOffice(value); setPage(1) }} onResetAdditional={resetDetailFilters}><div className="collection-office-filter-field"><Label htmlFor="ph-mapping-detail-page-size">Jumlah baris</Label><FilterMenuSelect id="ph-mapping-detail-page-size" ariaLabel="Jumlah baris" value={pageSize} onValueChange={(value) => { setPageSize(value); setPage(1) }} options={[{ value: '25', label: '25 baris' }, { value: '50', label: '50 baris' }, { value: '100', label: '100 baris' }]} /></div></CollectionFiltersPopover></div>
        </div>
        {!loading && error && <PageStatus state="error" message={error} />}
        {loading ? <PageStatus state="loading" /> : !error && data?.items.length ? <>
          <div className="ph-visit-table-wrap ph-mapping-table-wrap"><table className="ph-visit-table ph-mapping-account-table"><thead><tr><th>Debitur / rekening</th><th>Kantor</th><th>Saldo hapus buku</th><th>Amount Collect</th><th>Nominal janji bayar</th><th>Sisa saldo PH</th><th>Kunjungan</th><th>Terakhir dikunjungi</th><th /></tr></thead><tbody>{data.items.map((account) => <tr key={`${account.kode_kantor}-${account.nomor_rekening}`}>
            <td>{canOpenAccountDetail ? <Link className="ph-mapping-employee-link" to={accountHref(account.nomor_rekening, new URLSearchParams({ created: snapshot.created, actual_date: snapshot.actualDate }).toString())}><strong>{account.nama_nasabah || 'Nama debitur tidak tersedia'}</strong><small>{account.nomor_rekening}</small><small className="ph-visit-secondary">{account.alamat || [account.desa, account.kecamatan, account.kabupaten_kota].filter(Boolean).join(', ') || 'Alamat belum tersedia'}</small></Link> : <span className="ph-mapping-employee-link"><strong>{account.nama_nasabah || 'Nama debitur tidak tersedia'}</strong><small>{account.nomor_rekening}</small><small className="ph-visit-secondary">{account.alamat || [account.desa, account.kecamatan, account.kabupaten_kota].filter(Boolean).join(', ') || 'Alamat belum tersedia'}</small></span>}</td>
            <td>{account.kode_kantor || '—'}{account.nama_kantor ? <small>{account.nama_kantor}</small> : null}</td>
            <td>{formatPhCurrency(account.saldo_hapus_buku)}</td><td><strong>{formatPhCurrency(account.amount_call ?? null)}</strong></td><td>{formatPhCurrency(account.last_promise_amount ?? null)}</td><td>{formatPhCurrency(account.saldo_ph)}</td>
            <td>{countFormatter.format(account.visit_frequency || 0)}{account.last_visit_status ? <small>{account.last_visit_status === 'contacted' ? 'Ditemui' : 'Belum ditemui'}</small> : null}</td>
            <td>{account.last_visit_at ? formatPhDate(account.last_visit_at.slice(0, 10)) : '—'}</td>
            <td>{canOpenAccountDetail && <Button asChild variant="ghost" size="icon-sm" aria-label={`Buka detail ${account.nama_nasabah || account.nomor_rekening}`}><Link to={accountHref(account.nomor_rekening, new URLSearchParams({ created: snapshot.created, actual_date: snapshot.actualDate }).toString())}><ArrowRight size={15} /></Link></Button>}</td>
          </tr>)}</tbody></table></div>
          <div className="ph-visit-mobile-list">{data.items.map((account) => {
            const address = account.alamat || [account.desa, account.kecamatan, account.kabupaten_kota].filter(Boolean).join(', ') || 'Alamat belum tersedia'
            const content = <><div><strong>{account.nama_nasabah || 'Nama debitur tidak tersedia'}</strong><span>{account.nomor_rekening} · {account.kode_kantor}</span></div><Badge variant="secondary">{countFormatter.format(account.visit_frequency || 0)} kunjungan</Badge><small>{account.nama_kantor || 'Kantor'} · {account.last_visit_at ? `Terakhir ${formatPhDate(account.last_visit_at.slice(0, 10))}` : 'Belum dikunjungi'}</small><small className="ph-visit-mobile-note">{address}</small><div className="ph-visit-mobile-values"><span>Saldo hapus buku<strong>{formatPhCurrency(account.saldo_hapus_buku)}</strong></span><span>Amount Collect<strong>{formatPhCurrency(account.amount_call ?? null)}</strong></span><span>Nominal janji bayar<strong>{formatPhCurrency(account.last_promise_amount ?? null)}</strong></span></div></>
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
