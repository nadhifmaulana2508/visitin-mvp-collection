import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronLeft, ChevronRight, Save, Search, ShieldCheck, ShieldX, TriangleAlert, UserRoundCog, X } from 'lucide-react'
import { toast } from 'sonner'
import { CollectionFiltersPopover } from '@/components/collection-office-filter'
import { CollectionReportToggle, CollectionSearchPopover } from '@/components/collection-toolbar-actions'
import { FilterMenuSelect } from '@/components/filter-menu-select'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { appContext } from '@/lib/app-context'
import {
  assignPhPics,
  formatPhCurrency as formatCurrency,
  formatPhDate as formatSourceDate,
  loadPhPicEmployees,
  type PhDebtor,
  type PhListResponse,
  type PhPicEmployee,
} from '@/lib/collection-ph-api'

type ApiEnvelope = { status: number; message?: string; data?: PhListResponse | null }
type LoadState = 'loading' | 'ready' | 'error' | 'forbidden' | 'unauthorized' | 'unavailable'

const countFormatter = new Intl.NumberFormat('id-ID')

function todayJakarta() {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date()).map(({ type, value }) => [type, value])) as Record<string, string>

  return `${parts.year}-${parts.month}-${parts.day}`
}

function nextDate(value: string) {
  const [year, month, day] = value.split('-').map(Number)
  return new Date(Date.UTC(year, month - 1, day + 1)).toISOString().slice(0, 10)
}

function defaultActualDate(closingDate: string) {
  const today = todayJakarta()
  return today > closingDate ? today : nextDate(closingDate)
}

function writeoffYearOptions() {
  const currentYear = Number(todayJakarta().slice(0, 4))
  return [
    { value: 'all', label: 'Semua tahun' },
    { value: 'before_2020', label: '<= 2019' },
    ...Array.from({ length: Math.max(0, currentYear - 2019) }, (_, index) => {
      const year = String(2020 + index)
      return { value: year, label: year }
    }),
  ]
}

export function CollectionPhListPage() {
  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [korwilFilter, setKorwilFilter] = useState('all')
  const [officeFilter, setOfficeFilter] = useState('all')
  const [createdFilter, setCreatedFilter] = useState('2026-11-30')
  const [actualDate, setActualDate] = useState(() => defaultActualDate('2026-11-30'))
  const [writeoffYear, setWriteoffYear] = useState('all')
  const [paymentStatus, setPaymentStatus] = useState('all')
  const [visitStatus, setVisitStatus] = useState('all')
  const [picStatus, setPicStatus] = useState<'all' | 'mapped' | 'unmapped'>('all')
  const [promiseAction, setPromiseAction] = useState('all')
  const [visitFrequency, setVisitFrequency] = useState('all')
  const [kabupatenFilter, setKabupatenFilter] = useState('all')
  const [kecamatanFilter, setKecamatanFilter] = useState('all')
  const [desaFilter, setDesaFilter] = useState('all')
  const [page, setPage] = useState(1)
  const [perPage, setPerPage] = useState(25)
  const [reload, setReload] = useState(0)
  const [data, setData] = useState<PhListResponse | null>(null)
  const [officeOptions, setOfficeOptions] = useState<PhListResponse['offices']>([])
  const [korwilOptions, setKorwilOptions] = useState<PhListResponse['korwils']>([])
  const [state, setState] = useState<LoadState>('loading')
  const [errorMessage, setErrorMessage] = useState('')
  const [mappingMode, setMappingMode] = useState(false)
  const [selectedAccounts, setSelectedAccounts] = useState<Array<{ kode_kantor: string; nomor_rekening: string }>>([])
  const [assignmentOpen, setAssignmentOpen] = useState(false)
  const [employees, setEmployees] = useState<PhPicEmployee[]>([])
  const [employeesLoading, setEmployeesLoading] = useState(false)
  const [employeesError, setEmployeesError] = useState('')
  const [selectedEmployeeId, setSelectedEmployeeId] = useState('')
  const [assignmentSaving, setAssignmentSaving] = useState(false)
  const [employeeReload, setEmployeeReload] = useState(0)

  const basePath = (appContext?.basePath || '').replace(/\/$/, '')
  const canManagePhMapping = appContext?.canManagePhMapping === true

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search.trim()), 250)
    return () => window.clearTimeout(timer)
  }, [search])

  useEffect(() => {
    const controller = new AbortController()
    const params = new URLSearchParams({
      action: 'collection_ph_list',
      page: String(page),
      per_page: String(perPage),
    })
    params.set('created', createdFilter)
    params.set('actual_date', actualDate)
    params.set('payment_status', paymentStatus)
    params.set('pic_status', picStatus)
    params.set('writeoff_year', writeoffYear)
    params.set('visit_status', visitStatus)
    params.set('promise_action', promiseAction)
    params.set('visit_frequency', visitFrequency)
    if (kabupatenFilter !== 'all') params.set('kabupaten_kota', kabupatenFilter)
    if (kecamatanFilter !== 'all') params.set('kecamatan', kecamatanFilter)
    if (desaFilter !== 'all') params.set('desa', desaFilter)
    if (korwilFilter !== 'all') params.set('korwil', korwilFilter)
    if (debouncedSearch) params.set('q', debouncedSearch)
    if (officeFilter !== 'all') params.set('kode_kantor', officeFilter)

    setState('loading')
    setData(null)
    setErrorMessage('')

    fetch(`${basePath}/api/?${params.toString()}`, {
      method: 'GET',
      credentials: 'include',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    })
      .then(async (response) => {
        let payload: ApiEnvelope
        try {
          payload = await response.json() as ApiEnvelope
        } catch {
          throw new Error('Respons server tidak dapat dibaca. Muat ulang halaman atau coba lagi.')
        }

        if (response.status === 401) {
          setState('unauthorized')
          return
        }
        if (response.status === 403) {
          setState('forbidden')
          setErrorMessage(payload.message || 'Akun ini belum memiliki akses Hapus Buku.')
          return
        }
        if (response.status === 404) {
          setState('unavailable')
          setErrorMessage(payload.message || 'Data PH lokal tidak aktif di lingkungan ini.')
          return
        }
        if (!response.ok || payload.status !== 200 || !payload.data) {
          throw new Error(payload.message || 'Daftar PH gagal dimuat. Coba lagi.')
        }

        setData(payload.data)
        setPaymentStatus(payload.data.filters.payment_status)
        setPicStatus(payload.data.filters.pic_status)
        setWriteoffYear(payload.data.filters.writeoff_year)
        setVisitStatus(payload.data.filters.visit_status)
        setOfficeOptions(payload.data.offices)
        setKorwilOptions(payload.data.korwils)
        setState('ready')
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === 'AbortError') return
        setErrorMessage(error instanceof Error ? error.message : 'Daftar PH gagal dimuat. Coba lagi.')
        setState('error')
      })

    return () => controller.abort()
  }, [actualDate, basePath, createdFilter, debouncedSearch, desaFilter, kabupatenFilter, kecamatanFilter, korwilFilter, officeFilter, page, paymentStatus, perPage, picStatus, promiseAction, reload, visitFrequency, visitStatus, writeoffYear])

  useEffect(() => {
    setSelectedAccounts([])
    setMappingMode(false)
    setAssignmentOpen(false)
  }, [actualDate, createdFilter, debouncedSearch, desaFilter, kabupatenFilter, kecamatanFilter, korwilFilter, officeFilter, paymentStatus, picStatus, promiseAction, visitFrequency, visitStatus, writeoffYear])

  const mappingOfficeCode = selectedAccounts[0]?.kode_kantor || ''
  const mappingOfficeName = data?.offices.find((office) => office.kode_kantor === mappingOfficeCode)?.nama_kantor || `Kantor ${mappingOfficeCode || '-'}`

  useEffect(() => {
    if (!assignmentOpen || !mappingOfficeCode) return

    const controller = new AbortController()
    setEmployeesLoading(true)
    setEmployeesError('')
    setEmployees([])
    setSelectedEmployeeId('')
    loadPhPicEmployees(basePath, mappingOfficeCode, createdFilter, controller.signal)
      .then((response) => setEmployees(response.employees))
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === 'AbortError') return
        setEmployeesError(error instanceof Error ? error.message : 'Daftar pegawai kantor gagal dimuat.')
      })
      .finally(() => {
        if (!controller.signal.aborted) setEmployeesLoading(false)
      })

    return () => controller.abort()
  }, [assignmentOpen, basePath, createdFilter, employeeReload, mappingOfficeCode])

  const pagination = data?.pagination
  const firstResult = pagination && pagination.total_rows > 0
    ? (pagination.page - 1) * pagination.per_page + 1
    : 0
  const lastResult = pagination
    ? Math.min(pagination.page * pagination.per_page, pagination.total_rows)
    : 0

  function updateSearch(value: string) {
    setSearch(value)
    setPage(1)
  }

  function updatePerPage(value: string) {
    setPerPage(Number(value))
    setPage(1)
  }

  function updateOffice(value: string) {
    setOfficeFilter(value)
    resetGeographyFilters()
    setPage(1)
  }

  function updateKorwil(value: string) {
    setKorwilFilter(value)
    setOfficeFilter('all')
    resetGeographyFilters()
    setPage(1)
  }

  function resetGeographyFilters() {
    setKabupatenFilter('all')
    setKecamatanFilter('all')
    setDesaFilter('all')
  }

  function resetAdditionalFilters() {
    setCreatedFilter('2026-11-30')
    setActualDate(defaultActualDate('2026-11-30'))
    setPerPage(25)
    setWriteoffYear('all')
    setPaymentStatus('all')
    setPicStatus('all')
    setVisitStatus('all')
    setPromiseAction('all')
    setVisitFrequency('all')
    resetGeographyFilters()
    setPage(1)
  }

  function updateClosingDate(value: string) {
    const nextClosingDate = value || '2026-11-30'
    setCreatedFilter(nextClosingDate)
    setActualDate((current) => current <= nextClosingDate ? nextDate(nextClosingDate) : current)
    setPage(1)
  }

  function toggleSelection(debtor: PhDebtor, checked: boolean) {
    const officeCode = debtor.kode_kantor || ''
    if (!officeCode) {
      toast.error('Kode kantor rekening ini tidak tersedia.')
      return
    }
    if (checked && mappingOfficeCode && mappingOfficeCode !== officeCode) {
      toast.error('Satu mapping hanya dapat berisi rekening dari satu kantor.')
      return
    }
    const alreadySelected = selectedAccounts.some((account) => account.kode_kantor === officeCode && account.nomor_rekening === debtor.nomor_rekening)
    if (checked && !alreadySelected && selectedAccounts.length >= 100) {
      toast.error('Maksimal 100 rekening dalam satu mapping.')
      return
    }
    setSelectedAccounts((current) => {
      const exists = current.some((account) => account.kode_kantor === officeCode && account.nomor_rekening === debtor.nomor_rekening)
      if (checked) return exists ? current : [...current, { kode_kantor: officeCode, nomor_rekening: debtor.nomor_rekening }]
      return current.filter((account) => account.kode_kantor !== officeCode || account.nomor_rekening !== debtor.nomor_rekening)
    })
  }

  function cancelMappingSelection() {
    setSelectedAccounts([])
    setMappingMode(false)
    setAssignmentOpen(false)
  }

  async function saveMapping() {
    if (!mappingOfficeCode || !selectedEmployeeId || selectedAccounts.length === 0) return
    setAssignmentSaving(true)
    try {
      const result = await assignPhPics(basePath, {
        kode_kantor: mappingOfficeCode,
        created: createdFilter,
        accounts: selectedAccounts.map((account) => account.nomor_rekening),
        employee_id: selectedEmployeeId,
      })
      toast.success(`${countFormatter.format(result.mapped_accounts)} rekening dipetakan ke ${result.employee.full_name}.`)
      setAssignmentOpen(false)
      setSelectedAccounts([])
      setMappingMode(false)
      setReload((current) => current + 1)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Mapping PIC gagal disimpan.')
    } finally {
      setAssignmentSaving(false)
    }
  }

  return (
    <div className="page-stack ph-list-page">
      <Card className="collection-list-card ph-list-card">
        <CardHeader className="ph-list-header">
          <div className="ph-list-context">
            <span className="ph-list-scope" role="status"><ShieldCheck size={13} />{data?.scope.label || 'Cakupan mengikuti akses akun'}</span>
            <span className="ph-list-snapshot">Closing · {formatSourceDate(data?.filters.created || createdFilter)}</span>
            <span className="ph-list-snapshot">Actual · {formatSourceDate(actualDate)}</span>
          </div>
          <div className="ph-balance-summary"><span>Total saldo PH</span><strong>{data ? formatCurrency(data.summary.total_saldo_ph) : '—'}</strong></div>
        </CardHeader>
        <CardContent className="list-card-content ph-list-content" aria-busy={state === 'loading'}>
          <div className="ph-list-toolbar">
            <div className="collection-toolbar-actions">
              <CollectionSearchPopover value={search} onChange={updateSearch} label="Cari data PH" placeholder="Nama, rekening, alamat, wilayah, atau kantor" />
              <CollectionReportToggle view="list" />
              {canManagePhMapping && (!mappingMode ? (
                <Button
                  type="button"
                  variant="outline"
                  className="ph-mapping-trigger"
                  onClick={() => { setSelectedAccounts([]); setMappingMode(true) }}
                  disabled={state !== 'ready' || !data?.items.length}
                ><UserRoundCog size={15} /><span>Mapping</span></Button>
              ) : (
                <>
                  <Button
                    type="button"
                    className="ph-mapping-trigger"
                    onClick={() => setAssignmentOpen(true)}
                    disabled={selectedAccounts.length === 0}
                  ><Save size={15} /><span><span className="ph-mapping-long-label">Simpan mapping</span><span className="ph-mapping-short-label">Simpan</span>{selectedAccounts.length ? ` · ${countFormatter.format(selectedAccounts.length)}` : ''}</span></Button>
                  <Button type="button" variant="ghost" className="ph-mapping-cancel" aria-label="Batalkan pemilihan rekening" title="Batalkan pemilihan rekening" onClick={cancelMappingSelection}>
                    <X size={15} /><span>Batal</span>
                  </Button>
                </>
              ))}
              <CollectionFiltersPopover
                korwils={korwilOptions}
                offices={officeOptions}
                korwilValue={korwilFilter}
                officeValue={officeFilter}
                additionalActiveCount={Number(createdFilter !== '2026-11-30') + Number(actualDate !== defaultActualDate('2026-11-30')) + Number(perPage !== 25) + Number(writeoffYear !== 'all') + Number(paymentStatus !== 'all') + Number(picStatus !== 'all') + Number(visitStatus !== 'all') + Number(promiseAction !== 'all') + Number(visitFrequency !== 'all') + Number(kabupatenFilter !== 'all') + Number(kecamatanFilter !== 'all') + Number(desaFilter !== 'all')}
                onKorwilChange={updateKorwil}
                onOfficeChange={updateOffice}
                onResetAdditional={resetAdditionalFilters}
              >
                <div className="collection-filter-extra-grid">
                  <label className="ph-created-filter">
                    <span>Created · Closing</span>
                    <Input type="date" value={createdFilter} aria-label="Tanggal Created snapshot Closing" onChange={(event) => updateClosingDate(event.target.value)} />
                  </label>
                  <label className="ph-created-filter">
                    <span>Actual · Harian</span>
                    <Input
                      type="date"
                      value={actualDate}
                      min={nextDate(createdFilter)}
                      aria-label="Tanggal Actual atau Harian"
                      onChange={(event) => { setActualDate(event.target.value || defaultActualDate(createdFilter)); setPage(1) }}
                    />
                  </label>
                  <div className="collection-office-filter-field">
                    <Label htmlFor="ph-writeoff-year">Tahun hapus buku</Label>
                    <FilterMenuSelect
                      id="ph-writeoff-year"
                      ariaLabel="Filter tahun hapus buku"
                      value={writeoffYear}
                      onValueChange={(value) => { setWriteoffYear(value); setPage(1) }}
                      options={writeoffYearOptions()}
                    />
                  </div>
                  <div className="collection-office-filter-field">
                    <Label htmlFor="ph-payment-status">Status bayar</Label>
                    <FilterMenuSelect
                      id="ph-payment-status"
                      ariaLabel="Filter status pembayaran"
                      value={paymentStatus}
                      onValueChange={(value) => { setPaymentStatus(value); setPage(1) }}
                      options={[
                        { value: 'all', label: 'Semua status' },
                        { value: 'paid', label: 'Sudah bayar' },
                        { value: 'unpaid', label: 'Belum bayar' },
                      ]}
                    />
                  </div>
                  <div className="collection-office-filter-field">
                    <Label htmlFor="ph-pic-status">Status mapping PIC</Label>
                    <FilterMenuSelect
                      id="ph-pic-status"
                      ariaLabel="Filter status mapping PIC"
                      value={picStatus}
                      onValueChange={(value) => { setPicStatus(value as 'all' | 'mapped' | 'unmapped'); setPage(1) }}
                      options={[
                        { value: 'all', label: 'Semua mapping' },
                        { value: 'mapped', label: 'Sudah mapping' },
                        { value: 'unmapped', label: 'Belum mapping' },
                      ]}
                    />
                  </div>
                  <div className="collection-office-filter-field">
                    <Label htmlFor="ph-visit-status">Status kunjungan terakhir</Label>
                    <FilterMenuSelect
                      id="ph-visit-status"
                      ariaLabel="Filter status kunjungan terakhir"
                      value={visitStatus}
                      onValueChange={(value) => { setVisitStatus(value); setPage(1) }}
                      options={[
                        { value: 'all', label: 'Semua status' },
                        { value: 'contacted', label: 'Contacted' },
                        { value: 'non_contacted', label: 'Non-contacted' },
                        { value: 'none', label: 'Belum ada kunjungan' },
                      ]}
                    />
                  </div>
                  <div className="collection-office-filter-field">
                    <Label htmlFor="ph-promise-action">Janji bayar terakhir</Label>
                    <FilterMenuSelect
                      id="ph-promise-action"
                      ariaLabel="Filter kode janji bayar terakhir dalam rentang"
                      value={promiseAction}
                      onValueChange={(value) => { setPromiseAction(value); setPage(1) }}
                      options={[
                        { value: 'all', label: 'Semua status' },
                        { value: 'none', label: 'Belum ada janji' },
                        { value: 'PTP', label: 'PTP · Promise to Pay' },
                        { value: 'PET', label: 'PET · Pick up Promise Taken' },
                        { value: 'PPK', label: 'PPK · Pick up Payment Collected' },
                        { value: 'LNS', label: 'LNS · Pelunasan' },
                        { value: 'RES', label: 'RES · Restruktur' },
                      ]}
                    />
                  </div>
                  <div className="collection-office-filter-field">
                    <Label htmlFor="ph-visit-frequency">Frekuensi kunjungan</Label>
                    <FilterMenuSelect
                      id="ph-visit-frequency"
                      ariaLabel="Filter frekuensi kunjungan dalam rentang"
                      value={visitFrequency}
                      onValueChange={(value) => { setVisitFrequency(value); setPage(1) }}
                      options={[
                        { value: 'all', label: 'Semua frekuensi' },
                        { value: '0', label: 'Belum dikunjungi' },
                        { value: '1', label: '1 kali' },
                        { value: '2_3', label: '2–3 kali' },
                        { value: '4_plus', label: '4 kali atau lebih' },
                      ]}
                    />
                  </div>
                  <div className="collection-office-filter-field">
                    <Label htmlFor="ph-filter-kabupaten">Kabupaten / kota</Label>
                    <FilterMenuSelect
                      id="ph-filter-kabupaten"
                      ariaLabel="Filter kabupaten atau kota"
                      value={kabupatenFilter}
                      onValueChange={(value) => { setKabupatenFilter(value); setKecamatanFilter('all'); setDesaFilter('all'); setPage(1) }}
                      options={[
                        { value: 'all', label: 'Semua kabupaten / kota' },
                        ...(data?.regions.kabupaten_kota || []).map((value) => ({ value, label: value })),
                      ]}
                    />
                  </div>
                  <div className="collection-office-filter-field">
                    <Label htmlFor="ph-filter-kecamatan">Kecamatan</Label>
                    <FilterMenuSelect
                      id="ph-filter-kecamatan"
                      ariaLabel="Filter kecamatan"
                      value={kecamatanFilter}
                      onValueChange={(value) => { setKecamatanFilter(value); setDesaFilter('all'); setPage(1) }}
                      disabled={kabupatenFilter === 'all'}
                      options={[
                        { value: 'all', label: 'Semua kecamatan' },
                        ...(data?.regions.kecamatan || []).map((value) => ({ value, label: value })),
                      ]}
                    />
                  </div>
                  <div className="collection-office-filter-field">
                    <Label htmlFor="ph-filter-desa">Desa</Label>
                    <FilterMenuSelect
                      id="ph-filter-desa"
                      ariaLabel="Filter desa"
                      value={desaFilter}
                      onValueChange={(value) => { setDesaFilter(value); setPage(1) }}
                      disabled={kabupatenFilter === 'all' || kecamatanFilter === 'all'}
                      options={[
                        { value: 'all', label: 'Semua desa' },
                        ...(data?.regions.desa || []).map((value) => ({ value, label: value })),
                      ]}
                    />
                  </div>
                  <div className="collection-office-filter-field">
                    <Label htmlFor="ph-page-size">Jumlah baris</Label>
                    <FilterMenuSelect
                      id="ph-page-size"
                      ariaLabel="Jumlah baris per halaman"
                      value={String(perPage)}
                      onValueChange={updatePerPage}
                      className="ph-page-size"
                      options={[
                        { value: '25', label: '25 baris' },
                        { value: '50', label: '50 baris' },
                        { value: '100', label: '100 baris' },
                      ]}
                    />
                  </div>
                </div>
              </CollectionFiltersPopover>
            </div>
            <span className="ph-result-count" aria-live="polite">
              {state === 'ready' && pagination
                ? `${countFormatter.format(pagination.total_rows)} rekening`
                : state === 'loading' ? 'Memuat rekening…' : ''}
            </span>
          </div>

          {mappingMode && <div className="ph-mapping-selection-bar" role="status">
            <span>{mappingOfficeCode
              ? `${countFormatter.format(selectedAccounts.length)} rekening dipilih · ${mappingOfficeCode} · ${mappingOfficeName}`
              : 'Pilih rekening dari satu kantor untuk mulai mapping.'}</span>
            <small>Rekening yang sudah memiliki PIC akan dipindahkan ke pegawai baru.</small>
          </div>}

          {state === 'loading' && <PhListLoading />}

          {state === 'ready' && data?.amount_call && (!data.amount_call.available || data.amount_call.stale) && <div className="ph-amount-call-notice" role="status">
            {data.amount_call.message || (data.amount_call.stale
              ? 'Menampilkan ringkasan pembayaran dari cache terakhir karena pembaruan belum berhasil.'
              : 'Ringkasan pembayaran belum tersedia. Data rekening PH tetap ditampilkan.')}
          </div>}

          {state === 'ready' && data && data.items.length > 0 && <>
            <div className="ph-desktop-table-wrap" role="region" aria-label="Daftar rekening Hapus Buku" tabIndex={0}>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{mappingMode ? 'Pilih · Debitur / rekening' : 'Debitur / rekening'}</TableHead>
                    <TableHead className="text-right">Plafond / Saldo PH</TableHead>
                    <TableHead className="text-right">Amount Collect</TableHead>
                    <TableHead>Status bayar</TableHead>
                    <TableHead>Status kunjungan</TableHead>
                    <TableHead className="text-right">Kunjungan</TableHead>
                    <TableHead>Janji terakhir</TableHead>
                    <TableHead>Kantor / PIC</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.items.map((debtor) => <PhTableRow
                    debtor={debtor}
                    closingDate={createdFilter}
                    actualDate={actualDate}
                    selectionMode={mappingMode}
                    selected={selectedAccounts.some((account) => account.kode_kantor === debtor.kode_kantor && account.nomor_rekening === debtor.nomor_rekening)}
                    selectionDisabled={Boolean(mappingOfficeCode && mappingOfficeCode !== debtor.kode_kantor)}
                    onSelect={toggleSelection}
                    key={debtor.id}
                  />)}
                </TableBody>
              </Table>
            </div>
            <div className="ph-mobile-results">
              {data.items.map((debtor) => <PhMobileCard
                debtor={debtor}
                closingDate={createdFilter}
                actualDate={actualDate}
                selectionMode={mappingMode}
                selected={selectedAccounts.some((account) => account.kode_kantor === debtor.kode_kantor && account.nomor_rekening === debtor.nomor_rekening)}
                selectionDisabled={Boolean(mappingOfficeCode && mappingOfficeCode !== debtor.kode_kantor)}
                onSelect={toggleSelection}
                key={debtor.id}
              />)}
            </div>
          </>}

          {state === 'ready' && data && data.items.length === 0 && <div className="ph-empty-state">
            <Search size={19} aria-hidden="true" />
            <strong>{debouncedSearch ? 'Tidak ada rekening yang cocok' : 'Belum ada data PH'}</strong>
            <p>{debouncedSearch ? 'Periksa ejaan atau coba nomor rekening, nama, dan kantor.' : 'Database lokal belum berisi rekening PH.'}</p>
            {debouncedSearch && <Button variant="ghost" size="sm" onClick={() => updateSearch('')}>Hapus pencarian</Button>}
          </div>}

          {(state === 'error' || state === 'forbidden' || state === 'unauthorized' || state === 'unavailable') && <PhRequestState
            state={state}
            message={errorMessage}
            basePath={basePath}
            onRetry={() => setReload((current) => current + 1)}
          />}

          {state === 'ready' && pagination && pagination.total_rows > 0 && <div className="ph-pagination">
            <span>Menampilkan {countFormatter.format(firstResult)}–{countFormatter.format(lastResult)} dari {countFormatter.format(pagination.total_rows)}</span>
            <div className="ph-pagination-actions">
              <Button
                type="button"
                variant="outline"
                className="ph-page-button"
                onClick={() => setPage((current) => Math.max(1, current - 1))}
                disabled={pagination.page <= 1}
                aria-label="Halaman sebelumnya"
              ><ChevronLeft size={16} /><span>Sebelumnya</span></Button>
              <span className="ph-page-indicator">Halaman {pagination.page} dari {pagination.total_pages}</span>
              <Button
                type="button"
                variant="outline"
                className="ph-page-button"
                onClick={() => setPage((current) => Math.min(pagination.total_pages, current + 1))}
                disabled={pagination.page >= pagination.total_pages}
                aria-label="Halaman berikutnya"
              ><span>Berikutnya</span><ChevronRight size={16} /></Button>
            </div>
          </div>}
        </CardContent>
      </Card>
      <Dialog open={assignmentOpen} onOpenChange={setAssignmentOpen}>
        <DialogContent className="ph-pic-dialog">
          <DialogHeader>
            <DialogTitle>Mapping PIC penagihan</DialogTitle>
            <DialogDescription>
              Pilih pegawai aktif untuk {countFormatter.format(selectedAccounts.length)} rekening di {mappingOfficeCode} · {mappingOfficeName}.
            </DialogDescription>
          </DialogHeader>
          <div className="ph-pic-dialog-summary">
            <span>Snapshot Closing<strong>{formatSourceDate(createdFilter)}</strong></span>
            <span>Rekening dipilih<strong>{countFormatter.format(selectedAccounts.length)}</strong></span>
          </div>
          {employeesLoading && <div className="ph-pic-state" role="status"><Skeleton className="ph-loading-line" />Memuat pegawai aktif kantor…</div>}
          {!employeesLoading && employeesError && <div className="ph-pic-error" role="alert">
            <p>{employeesError}</p>
            <Button type="button" variant="outline" size="sm" onClick={() => setEmployeeReload((current) => current + 1)}>Coba lagi</Button>
          </div>}
          {!employeesLoading && !employeesError && employees.length === 0 && <div className="ph-pic-state" role="status">Tidak ada pegawai aktif yang tersedia untuk kantor ini.</div>}
          {!employeesLoading && !employeesError && employees.length > 0 && <div className="collection-office-filter-field ph-pic-employee-field">
            <Label htmlFor="ph-pic-employee">Pegawai aktif</Label>
            <FilterMenuSelect
              id="ph-pic-employee"
              ariaLabel="Pilih pegawai PIC penagihan"
              value={selectedEmployeeId}
              placeholder="Pilih pegawai"
              onValueChange={setSelectedEmployeeId}
              options={[
                ...employees.map((employee) => ({
                  value: employee.employee_id,
                  label: [employee.full_name, employee.job_position, `${countFormatter.format(employee.assigned_count)} rekening`].filter(Boolean).join(' · '),
                })),
              ]}
            />
          </div>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setAssignmentOpen(false)} disabled={assignmentSaving}>Batal</Button>
            <Button type="button" onClick={saveMapping} disabled={employeesLoading || Boolean(employeesError) || !selectedEmployeeId || assignmentSaving || employees.length === 0}>
              <Save size={15} />{assignmentSaving ? 'Menyimpan…' : 'Simpan mapping'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

function debtorDetailHref(account: string, closingDate: string, actualDate: string) {
  const params = new URLSearchParams({ created: closingDate, actual_date: actualDate })
  return `/collection/hapus-buku/${encodeURIComponent(account)}?${params.toString()}`
}

function paymentStatusLabel(status: PhDebtor['payment_status']) {
  if (status === 'paid') return 'Sudah bayar'
  if (status === 'unpaid') return 'Belum bayar'
  return 'Belum tersedia'
}

function visitStatusLabel(status: PhDebtor['last_visit_status']) {
  if (status === 'contacted') return 'Contacted'
  if (status === 'non_contacted') return 'Non-contacted'
  return 'Belum ada'
}

function PhTableRow({
  debtor,
  closingDate,
  actualDate,
  selectionMode,
  selected,
  selectionDisabled,
  onSelect,
}: {
  debtor: PhDebtor
  closingDate: string
  actualDate: string
  selectionMode: boolean
  selected: boolean
  selectionDisabled: boolean
  onSelect: (debtor: PhDebtor, checked: boolean) => void
}) {
  const detailHref = debtorDetailHref(debtor.nomor_rekening, closingDate, actualDate)
  return <TableRow>
    <TableCell className="ph-debtor-cell">
      <div className="ph-debtor-cell-inner">
        {selectionMode && <Checkbox
          className="ph-debtor-checkbox"
          checked={selected}
          disabled={selectionDisabled}
          aria-label={`Pilih rekening ${debtor.nomor_rekening}`}
          onCheckedChange={(checked) => onSelect(debtor, checked === true)}
        />}
        <div className="ph-debtor-cell-details">
          <Link className="ph-debtor-link" to={detailHref}>
            <strong>{debtor.nama_nasabah || 'Nama tidak tersedia'}</strong>
            <span>{debtor.nomor_rekening}</span>
          </Link>
          {debtor.nomor_rekening_lama && <small>Rekening lama: {debtor.nomor_rekening_lama}</small>}
          {debtor.alamat && <small className="ph-debtor-address" title={debtor.alamat}>{debtor.alamat}</small>}
        </div>
      </div>
    </TableCell>
    <TableCell className="ph-dual-balance-cell"><div className="ph-dual-balance"><span>Plafond<strong>{formatCurrency(debtor.plafond)}</strong></span><span>Saldo PH<strong>{formatCurrency(debtor.saldo_ph)}</strong></span></div></TableCell>
    <TableCell className="ph-last-payment-cell ph-amount-collect-cell"><strong>{formatCurrency(debtor.amount_call ?? null)}</strong><span>Terakhir · {formatSourceDate(debtor.last_payment?.transaction_date ?? null)}</span></TableCell>
    <TableCell><Badge variant="outline" className={`status-badge ${debtor.payment_status === 'paid' ? 'status-promise' : debtor.payment_status === 'unpaid' ? 'status-followup' : 'status-done'}`}>{paymentStatusLabel(debtor.payment_status)}</Badge></TableCell>
    <TableCell className="ph-last-payment-cell ph-visit-status-cell"><strong>{visitStatusLabel(debtor.last_visit_status)}</strong><span>{debtor.last_visit_code || 'Belum ada kunjungan'}{debtor.last_visit_at ? ` · ${formatSourceDate(debtor.last_visit_at.slice(0, 10))}` : ''}</span></TableCell>
    <TableCell className="ph-money-cell">{countFormatter.format(debtor.visit_frequency || 0)}×</TableCell>
    <TableCell className="ph-last-payment-cell"><strong>{debtor.last_promise_code || '-'}</strong><span>{formatSourceDate(debtor.last_promise_at?.slice(0, 10) ?? null)}</span></TableCell>
    <TableCell className="ph-office-cell"><div className="ph-office-pic">
      <span>{debtor.nama_kantor ? [debtor.kode_kantor, debtor.nama_kantor].filter(Boolean).join(' · ') : debtor.kode_kantor || '-'}</span>
      <small title={debtor.pic_employee_name || undefined}>{debtor.pic_employee_name ? `PIC · ${debtor.pic_employee_name}` : 'Belum dipetakan'}</small>
    </div></TableCell>
  </TableRow>
}

function PhMobileCard({
  debtor,
  closingDate,
  actualDate,
  selectionMode,
  selected,
  selectionDisabled,
  onSelect,
}: {
  debtor: PhDebtor
  closingDate: string
  actualDate: string
  selectionMode: boolean
  selected: boolean
  selectionDisabled: boolean
  onSelect: (debtor: PhDebtor, checked: boolean) => void
}) {
  const location = [debtor.alamat, debtor.desa, debtor.kecamatan, debtor.kabupaten_kota].filter(Boolean).join(', ')
  return <article className={`ph-mobile-card${selectionMode ? ' ph-mobile-card-selectable' : ''}`}>
    <div className="ph-mobile-card-main">
      {selectionMode && <Checkbox
        className="ph-debtor-checkbox"
        checked={selected}
        disabled={selectionDisabled}
        aria-label={`Pilih rekening ${debtor.nomor_rekening}`}
        onCheckedChange={(checked) => onSelect(debtor, checked === true)}
      />}
      <Link to={debtorDetailHref(debtor.nomor_rekening, closingDate, actualDate)} className="ph-mobile-card-link">
        <div className="ph-mobile-heading">
          <div>
            <strong>{debtor.nama_nasabah || 'Nama tidak tersedia'}</strong>
            <span>{debtor.nomor_rekening}</span>
          </div>
          <span className="ph-mobile-branch">{debtor.kode_kantor || '—'}</span>
        </div>
        <div className="ph-mobile-meta">
          <span>{debtor.nama_kantor || `Kantor ${debtor.kode_kantor || '-'}`}</span>
          <span className="ph-mobile-pic">{debtor.pic_employee_name ? `PIC · ${debtor.pic_employee_name}` : 'Belum dipetakan'}</span>
          {location && <span className="ph-mobile-address" title={location}>{location}</span>}
        </div>
        <div className="ph-mobile-amounts">
          <div className="ph-mobile-balance-group"><span>Plafond<strong>{formatCurrency(debtor.plafond)}</strong></span><span>Saldo PH<strong>{formatCurrency(debtor.saldo_ph)}</strong></span></div>
          <span>Saldo closing<strong>{formatCurrency(debtor.saldo_hapus_buku)}</strong></span>
          <span className="ph-mobile-payment"><span className="ph-mobile-payment-label">Amount Collect<small>Terakhir · {formatSourceDate(debtor.last_payment?.transaction_date ?? null)}</small></span><strong>{formatCurrency(debtor.amount_call ?? null)}</strong></span>
          <span>Status bayar<strong>{paymentStatusLabel(debtor.payment_status)}</strong></span>
          <span>Status kunjungan terakhir<strong>{visitStatusLabel(debtor.last_visit_status)}{debtor.last_visit_code ? ` · ${debtor.last_visit_code}` : ''}</strong></span>
          <span>Kunjungan dalam rentang<strong>{countFormatter.format(debtor.visit_frequency || 0)} kali</strong></span>
          <span>Janji bayar terakhir<strong>{debtor.last_promise_code || 'Belum ada'}</strong></span>
        </div>
      </Link>
    </div>
  </article>
}

function PhListLoading() {
  return <div className="ph-loading" role="status" aria-label="Memuat daftar PH">
    {Array.from({ length: 7 }, (_, index) => <div className="ph-loading-row" key={index}>
      <Skeleton className="ph-loading-name" />
      <Skeleton className="ph-loading-line" />
      <Skeleton className="ph-loading-line" />
    </div>)}
  </div>
}

function PhRequestState({ state, message, basePath, onRetry }: {
  state: Exclude<LoadState, 'loading' | 'ready'>
  message: string
  basePath: string
  onRetry: () => void
}) {
  const noPermission = state === 'forbidden'
  const unauthenticated = state === 'unauthorized'
  const unavailable = state === 'unavailable'
  const Icon = noPermission || unauthenticated ? ShieldX : TriangleAlert
  const title = noPermission
    ? 'Akses Hapus Buku belum tersedia'
    : unauthenticated
      ? 'Sesi login berakhir'
      : unavailable
        ? 'Data PH lokal tidak aktif'
        : 'Daftar PH gagal dimuat'

  return <div className="ph-request-state" role="alert">
    <Icon size={20} aria-hidden="true" />
    <strong>{title}</strong>
    <p>{message || 'Coba lagi atau hubungi administrator aplikasi.'}</p>
    {unauthenticated
      ? <Button type="button" variant="outline" onClick={() => window.location.assign(`${basePath}/login`)}>Login kembali</Button>
      : !noPermission && !unavailable
        ? <Button type="button" variant="outline" onClick={onRetry}>Coba lagi</Button>
        : null}
  </div>
}
