import { useEffect, useMemo, useState } from 'react'
import type { ColumnDef } from '@tanstack/react-table'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { ArrowUpRight, CalendarClock, CircleAlert, CircleCheck, Download, Search, UsersRound } from 'lucide-react'
import { toast } from 'sonner'
import { PageHeader } from '@/components/page-header'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { VisitinTable, type DataTableDateRange } from '@/components/data-table'
import { FilterMenuSelect } from '@/components/filter-menu-select'
import { CollectionFiltersPopover } from '@/components/collection-office-filter'
import { appContext } from '@/lib/app-context'
import { formatPhCurrency, formatPhDate } from '@/lib/collection-ph-api'
import { exportPhPromisesExcel, loadPhPromises, type PhPromiseItem } from '@/lib/collection-ph-promise-api'

type PromiseState = 'partial' | 'paid' | 'upcoming' | 'due' | 'overdue'
type Scope = 'all' | 'has_payment' | PromiseState

function jakartaToday() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date())
}

function stateFor(item: PhPromiseItem): PromiseState {
  if (item.promise_count > 0 && item.fulfilled_count >= item.promise_count) return 'paid'
  if (item.overdue_count > 0) return 'overdue'
  if (item.due_today_count > 0) return 'due'
  if (item.fulfilled_count > 0) return 'partial'
  return 'upcoming'
}

const stateLabels: Record<PromiseState, string> = { partial: 'Sudah bayar', paid: 'Sudah bayar', upcoming: 'Belum bayar', due: 'Hari ini', overdue: 'Terlewat' }
const codeLabels: Record<string, string> = { PTP: 'Promise to Pay', PET: 'Pick up Promise Taken', PPK: 'Pick up Payment Collected', LNS: 'Pelunasan', RES: 'Restruktur' }

export function CollectionPhPromisePage() {
  const [search, setSearch] = useState('')
  const [scope, setScope] = useState<Scope>('all')
  const [actionCode, setActionCode] = useState('all')
  const [office, setOffice] = useState('all')
  const [korwil, setKorwil] = useState('all')
  const [employee, setEmployee] = useState('all')
  const [dateRange, setDateRange] = useState<DataTableDateRange>(null)
  const [exporting, setExporting] = useState(false)
  const today = jakartaToday()
  const query = useQuery({ queryKey: ['collection-ph-promises'], queryFn: ({ signal }) => loadPhPromises(signal), staleTime: 60_000 })
  const filteredItems = useMemo(() => {
    const needle = search.trim().toLocaleLowerCase('id-ID')
    return (query.data?.items || []).filter((item) => {
      const matchesCode = actionCode === 'all' || item.kode_tindakan === actionCode
      const matchesOffice = office === 'all' || item.kode_kantor === office
      const officeKorwil = query.data?.offices.find((option) => option.kode_kantor === item.kode_kantor)?.korwil
      const matchesKorwil = korwil === 'all' || officeKorwil === korwil
      const matchesEmployee = employee === 'all' || item.employee_id === employee
      const matchesSearch = !needle || [item.nama_nasabah, item.nomor_rekening, item.kode_kantor, item.nama_kantor, item.employee_name].some((value) => value.toLocaleLowerCase('id-ID').includes(needle))
      const matchesDate = !dateRange || (item.tanggal_janji >= dateRange.from && item.tanggal_janji <= dateRange.to)
      return matchesCode && matchesOffice && matchesKorwil && matchesEmployee && matchesSearch && matchesDate
    })
  }, [query.data, actionCode, office, korwil, employee, search, dateRange])
  const items = useMemo(() => filteredItems.filter((item) => {
    const state = stateFor(item)
    return scope === 'all'
      || (scope === 'has_payment' ? item.fulfilled_count > 0
        : scope === 'partial' ? item.fulfilled_count > 0 && item.fulfilled_count < item.promise_count
          : scope === 'upcoming' ? item.upcoming_count > 0 && item.overdue_count === 0 && item.due_today_count === 0
            : state === scope)
  }), [filteredItems, scope])
  const filterOptions = useMemo(() => {
    const list = filteredItems
    const byCode = [...new Set(list.map((item) => item.kode_tindakan))].sort()
    const byEmployee = [...new Map(list.map((item) => [item.employee_id, item.employee_name || item.employee_id])).entries()].sort((a, b) => a[1].localeCompare(b[1], 'id'))
    return { byCode, byEmployee }
  }, [filteredItems])
  const counts = useMemo(() => {
    const list = items
    return {
      all: list.length,
      promises: list.reduce((total, item) => total + item.promise_record_count, 0),
      paid: list.filter((item) => item.fulfilled_count > 0).length,
      upcoming: list.filter((item) => item.upcoming_count > 0 && item.overdue_count === 0 && item.due_today_count === 0).length,
      due: list.filter((item) => item.due_today_count > 0).length,
      overdue: list.filter((item) => item.overdue_count > 0).length,
    }
  }, [items])
  const resetFilters = () => { setSearch(''); setScope('all'); setActionCode('all'); setOffice('all'); setKorwil('all'); setEmployee('all'); setDateRange(null) }
  async function exportPromisesExcel() {
    setExporting(true)
    try {
      const params = new URLSearchParams()
      if (search.trim()) params.set('q', search.trim())
      if (office !== 'all') params.set('kode_kantor', office)
      if (korwil !== 'all') params.set('korwil', korwil)
      if (actionCode !== 'all') params.set('promise_action', actionCode)
      if (employee !== 'all') params.set('employee_id', employee)
      if (scope !== 'all') params.set('promise_status', scope)
      if (dateRange?.from) params.set('promise_from', dateRange.from)
      if (dateRange?.to) params.set('promise_to', dateRange.to)
      const blob = await exportPhPromisesExcel((appContext?.basePath || '').replace(/\/$/, ''), params)
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = `janji-bayar-${today}.xlsx`
      document.body.append(anchor)
      anchor.click()
      anchor.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
      toast.success('File Excel janji bayar berhasil diunduh.')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Ekspor janji bayar gagal dibuat.')
    } finally {
      setExporting(false)
    }
  }
  useEffect(() => {
    if (employee !== 'all' && !filterOptions.byEmployee.some(([employeeId]) => employeeId === employee)) setEmployee('all')
  }, [employee, filterOptions.byEmployee])
  const additionalFilters = [
    { id: 'promise-status', label: 'Status janji', active: scope !== 'all', content: <FilterMenuSelect inline id="ph-promise-status-filter" ariaLabel="Filter status janji bayar" value={scope} onValueChange={(value) => setScope(value as Scope)} options={[{ value: 'all', label: 'Semua status' }, { value: 'partial', label: 'Sudah bayar sebagian' }, { value: 'paid', label: 'Semua janji ditepati' }, { value: 'upcoming', label: 'Belum bayar' }, { value: 'due', label: 'Hari ini' }, { value: 'overdue', label: 'Terlewat' }]} /> },
    { id: 'promise-type', label: 'Jenis janji', active: actionCode !== 'all', content: <FilterMenuSelect inline id="ph-promise-type-filter" ariaLabel="Filter jenis janji" value={actionCode} onValueChange={setActionCode} options={[{ value: 'all', label: 'Semua jenis' }, ...filterOptions.byCode.map((code) => ({ value: code, label: `${code} · ${codeLabels[code] || 'Janji bayar'}` }))]} /> },
    { id: 'promise-employee', label: 'Petugas', active: employee !== 'all', content: <FilterMenuSelect inline id="ph-promise-employee-filter" ariaLabel="Filter petugas" value={employee} onValueChange={setEmployee} searchable options={[{ value: 'all', label: 'Semua petugas' }, ...filterOptions.byEmployee.map(([value, label]) => ({ value, label }))]} /> },
  ]
  const columns = useMemo<ColumnDef<PhPromiseItem>[]>(() => [
    {
      id: 'debtor',
      accessorKey: 'nama_nasabah',
      header: 'Debitur',
      meta: { mobileRole: 'title', mobileLabel: 'Debitur' },
      cell: ({ row }) => <Link className="ph-promise-debtor" to={`/collection/hapus-buku/${encodeURIComponent(row.original.nomor_rekening)}`}><strong>{row.original.nama_nasabah || row.original.nomor_rekening}</strong><span>{row.original.nomor_rekening} · {row.original.nama_kantor || row.original.kode_kantor}</span></Link>,
    },
    {
      id: 'due',
      accessorKey: 'tanggal_janji',
      header: 'Jatuh tempo',
      meta: { mobileRole: 'detail', mobileLabel: 'Jatuh tempo' },
      cell: ({ row }) => {
        const item = row.original
        const state = stateFor(item)
        const progress = item.fulfilled_count > 0 ? `Sudah bayar ${item.fulfilled_count}/${item.promise_count}` : ''
        const outstandingState = item.overdue_count > 0 ? 'overdue' : item.due_today_count > 0 ? 'due' : 'upcoming'
        return <div className="ph-promise-due"><strong>{formatPhDate(item.outstanding_due_date || item.tanggal_janji)}</strong>
          {progress && <Badge variant="outline" className="ph-promise-badge is-paid">{progress}</Badge>}
          {state !== 'paid' && <Badge variant="outline" className={`ph-promise-badge is-${outstandingState}`}>{stateLabels[outstandingState]}{outstandingState === 'overdue' && item.overdue_count > 1 ? ` · ${item.overdue_count}` : ''}</Badge>}
        </div>
      },
    },
    {
      id: 'promise',
      accessorKey: 'nominal_janji',
      header: 'Nominal janji',
      meta: { mobileRole: 'detail', mobileLabel: 'Nominal janji' },
      cell: ({ row }) => <><strong>{formatPhCurrency(row.original.nominal_janji)}</strong><span className="ph-promise-code">{row.original.kode_tindakan} · {codeLabels[row.original.kode_tindakan] || 'Janji bayar'}</span></>,
    },
    {
      id: 'promiseCount',
      accessorKey: 'promise_count',
      header: 'Jumlah janji',
      meta: { mobileRole: 'detail', mobileLabel: 'Jumlah janji bayar' },
      cell: ({ row }) => <div className="ph-promise-count"><Badge variant="secondary">{row.original.promise_count} janji</Badge><span>{row.original.fulfilled_count}/{row.original.promise_count} ditepati</span></div>,
    },
    {
      id: 'amountCollect',
      accessorKey: 'amount_call',
      header: 'Amount Collect',
      meta: { mobileRole: 'detail', mobileLabel: 'Amount Collect' },
      cell: ({ row }) => <><strong>{row.original.amount_call_available ? formatPhCurrency(row.original.amount_call) : 'Belum tersedia'}</strong><span className="ph-promise-code">Periode {formatPhDate(row.original.closing_date)}–{formatPhDate(query.data?.amount_call_actual_date || null)}</span><span className="ph-promise-code">Pembayaran terakhir: {row.original.last_payment_date ? `${formatPhCurrency(row.original.last_payment_amount)} · ${formatPhDate(row.original.last_payment_date)}` : 'Belum ada'}</span></>,
    },
    {
      id: 'employee',
      accessorKey: 'employee_name',
      header: 'Petugas',
      meta: { mobileRole: 'detail', mobileLabel: 'Petugas' },
      cell: ({ row }) => <><strong>{row.original.employee_name || row.original.employee_id || 'Petugas'}</strong><span className="ph-promise-code">Dicatat {formatPhDate(row.original.recorded_at.slice(0, 10))}</span></>,
    },
    {
      id: 'action',
      header: 'Detail debitur',
      enableSorting: false,
      meta: { mobileRole: 'actions', mobileLabel: 'Sumber kunjungan' },
      cell: ({ row }) => <Link className="ph-promise-open" to={`/collection/hapus-buku/${encodeURIComponent(row.original.nomor_rekening)}`} aria-label={`Buka detail debitur ${row.original.nama_nasabah}`}><ArrowUpRight size={17} /></Link>,
    },
  ], [query.data?.amount_call_actual_date, today])

  return <div className="page-stack ph-promise-page">
    <PageHeader title="Janji Bayar" description="PPK menunaikan satu janji tertua dan LNS menunaikan semua janji terbuka jika Amount Collect menunjukkan pembayaran. Amount Collect Rp0 tetap belum dibayar, termasuk untuk janji yang sudah lewat tanggal." />
    <div className="ph-promise-summary" aria-label="Ringkasan janji bayar">
      <button type="button" className={`ph-promise-stat${scope === 'all' ? ' is-active' : ''}`} onClick={() => setScope('all')}><span><UsersRound size={17} />Debitur berjanji</span><strong>{query.isLoading ? '—' : counts.all}</strong></button>
      <div className="ph-promise-stat"><span><CalendarClock size={17} />Catatan janji</span><strong>{query.isLoading ? '—' : counts.promises}</strong></div>
      <button type="button" className={`ph-promise-stat is-paid${scope === 'has_payment' ? ' is-active' : ''}`} onClick={() => setScope('has_payment')}><span><CircleCheck size={17} />Sudah bayar</span><strong>{query.isLoading ? '—' : counts.paid}</strong></button>
      <button type="button" className={`ph-promise-stat${scope === 'upcoming' ? ' is-active' : ''}`} onClick={() => setScope('upcoming')}><span><CircleCheck size={17} />Akan datang</span><strong>{query.isLoading ? '—' : counts.upcoming}</strong></button>
      <button type="button" className={`ph-promise-stat${scope === 'due' ? ' is-active' : ''}`} onClick={() => setScope('due')}><span><CalendarClock size={17} />Jatuh tempo hari ini</span><strong>{query.isLoading ? '—' : counts.due}</strong></button>
      <button type="button" className={`ph-promise-stat is-risk${scope === 'overdue' ? ' is-active' : ''}`} onClick={() => setScope('overdue')}><span><CircleAlert size={17} />Terlewat</span><strong>{query.isLoading ? '—' : counts.overdue}</strong></button>
    </div>
    <section className="ph-promise-panel" aria-busy={query.isFetching}>
      <VisitinTable
        ariaLabel="Daftar janji bayar PH"
        columns={columns}
        data={items}
        variant="standard"
        enableSorting
        toolbar={<div className="credit-search"><Search size={16} /><Input aria-label="Cari debitur, rekening, kantor, atau petugas" placeholder="Cari debitur, rekening, kantor…" value={search} onChange={(event) => setSearch(event.target.value)} /></div>}
        toolbarAfterDate={<div className="collection-toolbar-actions">
          <CollectionFiltersPopover
            key={`${korwil}:${office}`}
            standardTrigger
            korwils={query.data?.korwils || []}
            offices={query.data?.offices || []}
            korwilValue={korwil}
            officeValue={office}
            onKorwilChange={setKorwil}
            onOfficeChange={setOffice}
            additionalActiveCount={additionalFilters.filter((item) => item.active).length + Number(dateRange !== null)}
            filterItems={additionalFilters}
            onResetAdditional={() => { setScope('all'); setActionCode('all'); setEmployee('all'); setDateRange(null); setSearch('') }}
          />
          <Button type="button" variant="outline" size="icon" className="collection-toolbar-icon" aria-label="Ekspor janji bayar ke Excel" title="Ekspor Excel (.xlsx)" onClick={() => void exportPromisesExcel()} disabled={exporting || query.isFetching}>
            <Download size={15} />
          </Button>
        </div>}
        dateFilter={{ getDate: (item) => item.tanggal_janji, value: dateRange, onChange: setDateRange }}
        externalFilterActive={Boolean(search.trim()) || scope !== 'all' || actionCode !== 'all' || office !== 'all' || korwil !== 'all' || employee !== 'all' || dateRange !== null}
        onResetExternalFilters={resetFilters}
        clientPagination={{ initialPageSize: 25, pageSizeOptions: [10, 25, 50], resultLabel: 'janji', statusText: query.isFetching ? 'Memuat data' : 'Data terbaru' }}
        emptyContent={query.isError ? <div className="ph-promise-empty is-error" role="alert"><strong>Daftar janji belum bisa dimuat.</strong><span>{query.error instanceof Error ? query.error.message : 'Periksa koneksi lalu coba lagi.'}</span><Button variant="outline" size="sm" onClick={() => void query.refetch()}>Coba lagi</Button></div> : <div className="ph-promise-empty"><CalendarClock size={20} /><strong>{query.isLoading ? 'Memuat janji bayar…' : search ? 'Tidak ada janji yang cocok' : 'Belum ada janji pada kategori ini'}</strong><span>{query.isLoading ? 'Data kunjungan sedang dimuat.' : 'Janji PTP, PET, dan RES dari kunjungan akan muncul di sini. PPK dan LNS menjadi catatan pembayaran.'}</span></div>}
        mobileCardMode="auto"
      />
      <div className="ph-promise-footnote">Data mengikuti akses rekening pengguna{appContext?.accountHandle?.ph ? ' yang dipetakan kepadanya' : ' sesuai cakupan kantor'}. Status ditampilkan untuk janji terbaru per debitur; janji lama tetap tersedia di riwayat detail.</div>
    </section>
  </div>
}
