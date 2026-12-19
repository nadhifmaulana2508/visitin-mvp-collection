import { useEffect, useMemo, useState } from 'react'
import { BriefcaseBusiness, CalendarDays, Eye, FileText, MapPinPlus, Plus, Search, ShieldAlert } from 'lucide-react'
import type { ColumnDef } from '@tanstack/react-table'
import { Link } from 'react-router-dom'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { DataTable } from '@/components/data-table'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
import { CompactFilterPopover } from '@/components/collection-office-filter'
import { FilterMenuSelect } from '@/components/filter-menu-select'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { appContext } from '@/lib/app-context'
import { PageHeader } from '@/components/page-header'
import { collectionNavigationLabels } from '@/components/collection-navigation'
import { formatPhCurrency, formatPhDate, isPhBalanceSettled, phVisitBlockedReason, type PhDebtor, type PhListResponse } from '@/lib/collection-ph-api'

type ApiEnvelope = { status: number; message?: string; data?: PhListResponse | null }
type LoadState = 'loading' | 'ready' | 'error' | 'forbidden' | 'unauthorized' | 'unavailable'

const countFormatter = new Intl.NumberFormat('id-ID')
const defaultClosingDate = '2026-11-30'

function jakartaToday() {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date()).map(({ type, value }) => [type, value])) as Record<string, string>
  return `${parts.year}-${parts.month}-${parts.day}`
}

function nextDate(value: string) {
  const [year, month, day] = value.split('-').map(Number)
  return new Date(Date.UTC(year, month - 1, day + 1)).toISOString().slice(0, 10)
}

function addDays(value: string, days: number) {
  const [year, month, day] = value.split('-').map(Number)
  if (!year || !month || !day) return ''
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10)
}

function accountDetailPath(account: string, closingDate: string, actualDate: string) {
  const query = new URLSearchParams({ created: closingDate, actual_date: actualDate })
  return `/account-handle/ph/${encodeURIComponent(account)}?${query.toString()}`
}

function newVisitPath(account: string, closingDate: string, actualDate: string) {
  const query = new URLSearchParams({ created: closingDate, actual_date: actualDate })
  return `/account-handle/ph/${encodeURIComponent(account)}/kunjungan/new?${query.toString()}`
}

function AccountVisitAction({ debtor, closingDate, actualDate, compact = false, iconOnly = false }: {
  debtor: Pick<PhDebtor, 'nomor_rekening' | 'nama_nasabah' | 'saldo_ph'>
  closingDate: string
  actualDate: string
  compact?: boolean
  iconOnly?: boolean
}) {
  const reason = phVisitBlockedReason(debtor.saldo_ph)
  const debtorLabel = debtor.nama_nasabah || debtor.nomor_rekening
  if (reason) {
    const label = isPhBalanceSettled(debtor.saldo_ph) ? 'Saldo lunas' : 'Saldo belum tersedia'
    return compact
      ? <Button type="button" size={iconOnly ? 'icon-sm' : 'sm'} variant={iconOnly ? 'ghost' : 'outline'} disabled title={reason} aria-label={`Catat kunjungan ${debtorLabel} tidak tersedia: ${label}`}>
        {iconOnly ? <MapPinPlus size={15} aria-hidden="true" /> : <><Plus size={14} />{label}</>}
      </Button>
      : <span className="text-xs text-muted-foreground" title={reason}>{label}</span>
  }

  return compact
    ? <Button asChild size={iconOnly ? 'icon-sm' : 'sm'} variant={iconOnly ? 'ghost' : 'default'}>
      <Link to={newVisitPath(debtor.nomor_rekening, closingDate, actualDate)} aria-label={`Catat kunjungan ${debtorLabel}`} title="Catat kunjungan">
        {iconOnly ? <MapPinPlus size={15} aria-hidden="true" /> : <><Plus size={14} />Catat kunjungan</>}
      </Link>
    </Button>
    : <Link className="text-primary hover:underline" to={newVisitPath(debtor.nomor_rekening, closingDate, actualDate)}>Catat kunjungan</Link>
}

export function AccountHandlePage() {
  const basePath = (appContext?.basePath || '').replace(/\/$/, '')
  const [closingDate, setClosingDate] = useState(defaultClosingDate)
  const [actualDate, setActualDate] = useState(jakartaToday)
  const [activeTab, setActiveTab] = useState<'accounts' | 'promises'>('accounts')
  const [kecamatanFilter, setKecamatanFilter] = useState('all')
  const [desaFilter, setDesaFilter] = useState('all')
  const [paymentStatus, setPaymentStatus] = useState('all')
  const [visitStatus, setVisitStatus] = useState('all')
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [reload, setReload] = useState(0)
  const [data, setData] = useState<PhListResponse | null>(null)
  const [state, setState] = useState<LoadState>('loading')
  const [error, setError] = useState('')

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSearch(searchInput.trim())
      setPage(1)
    }, 250)
    return () => window.clearTimeout(timer)
  }, [searchInput])

  useEffect(() => {
    const controller = new AbortController()
    const params = new URLSearchParams({
      action: 'collection_ph_my_accounts',
      created: closingDate,
      actual_date: actualDate,
      page: String(page),
      per_page: '25',
    })
    if (search) params.set('q', search)
    if (kecamatanFilter !== 'all') params.set('kecamatan', kecamatanFilter)
    if (desaFilter !== 'all') params.set('desa', desaFilter)
    if (paymentStatus !== 'all') params.set('payment_status', paymentStatus)
    if (visitStatus !== 'all') params.set('visit_status', visitStatus)
    if (activeTab === 'promises') {
      params.set('promise_due_from', nextDate(actualDate))
      params.set('promise_due_to', addDays(actualDate, 7))
    }
    setState('loading')
    setError('')

    fetch(`${basePath}/index.php?url=api/index&${params.toString()}`, {
      credentials: 'include',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    }).then(async (response) => {
      let payload: ApiEnvelope
      try {
        payload = await response.json() as ApiEnvelope
      } catch {
        throw new Error('Respons server tidak dapat dibaca.')
      }
      if (response.status === 401) {
        setState('unauthorized')
        setError(payload.message || 'Sesi login berakhir.')
        return
      }
      if (response.status === 403) {
        setState('forbidden')
        setError(payload.message || 'Belum ada rekening PH yang dipetakan ke akun ini.')
        return
      }
      if (response.status === 404) {
        setState('unavailable')
        setError(payload.message || 'Data PH lokal tidak aktif di lingkungan ini.')
        return
      }
      if (!response.ok || payload.status !== 200 || !payload.data) {
        throw new Error(payload.message || 'Daftar Account Handle gagal dimuat.')
      }
      setData(payload.data)
      setState('ready')
    }).catch((reason: unknown) => {
      if (reason instanceof DOMException && reason.name === 'AbortError') return
      setError(reason instanceof Error ? reason.message : 'Daftar Account Handle gagal dimuat.')
      setState('error')
    })

    return () => controller.abort()
  }, [actualDate, activeTab, basePath, closingDate, desaFilter, kecamatanFilter, page, paymentStatus, reload, search, visitStatus])

  const pagination = data?.pagination
  const columns = useMemo<ColumnDef<PhDebtor, any>[]>(() => [
    {
      id: 'debtor',
      header: 'Debitur / rekening',
      cell: ({ row }) => {
        const item = row.original
        return <>
          <strong className="block truncate font-medium text-foreground">{item.nama_nasabah || 'Nama tidak tersedia'}</strong>
          <span className="block truncate text-xs text-muted-foreground">{item.nomor_rekening}</span>
        </>
      },
    },
    {
      id: 'address',
      header: 'Alamat',
      cell: ({ row }) => {
        const item = row.original
        const address = [item.alamat, item.desa, item.kecamatan, item.kabupaten_kota].filter(Boolean).join(', ')
        return <span className="line-clamp-2 text-xs text-muted-foreground" title={address}>{address || 'Alamat belum tersedia'}</span>
      },
    },
    { id: 'balance', header: () => <div className="text-right">Saldo PH</div>, cell: ({ row }) => <div className="text-right font-medium">{formatPhCurrency(row.original.saldo_ph)}</div> },
    { id: 'collection', header: () => <div className="text-right">Amount collect</div>, cell: ({ row }) => <div className="text-right">{formatPhCurrency(row.original.amount_call ?? null)}<span className="block text-xs text-muted-foreground">{formatPhDate(row.original.last_payment?.transaction_date ?? null)}</span></div> },
    { id: 'payment', header: 'Status bayar', cell: ({ row }) => <Badge variant="outline" className={row.original.payment_status === 'paid' ? 'status-promise' : row.original.payment_status === 'unpaid' ? 'status-followup' : ''}>{row.original.payment_status === 'paid' ? 'Sudah bayar' : row.original.payment_status === 'unpaid' ? 'Belum bayar' : 'Belum tersedia'}</Badge> },
    { id: 'visit', header: 'Status kunjungan', cell: ({ row }) => <><span className="block">{row.original.last_visit_status === 'contacted' ? 'Contacted' : row.original.last_visit_status === 'non_contacted' ? 'Non-contacted' : 'Belum ada'}</span><span className="text-xs text-muted-foreground">{row.original.last_visit_code || '—'}{row.original.last_visit_at ? ` · ${formatPhDate(row.original.last_visit_at.slice(0, 10))}` : ''}</span></> },
    ...(activeTab === 'promises' ? [
      { id: 'promise', header: 'Janji bayar', cell: ({ row }: { row: { original: PhDebtor } }) => <div><strong className="block">{row.original.last_promise_code || 'PTP'}</strong><span className="text-xs text-muted-foreground">{formatPhDate(row.original.last_promise_at)}</span></div> },
      { id: 'promise-amount', header: () => <div className="text-right">Nominal janji</div>, cell: ({ row }: { row: { original: PhDebtor } }) => <div className="text-right">{formatPhCurrency(row.original.last_promise_amount ?? null)}</div> },
    ] : []),
    {
      id: 'actions',
      header: () => <div className="text-center">Aksi</div>,
      cell: ({ row }) => {
        const item = row.original
        return <div className="flex items-center justify-center gap-1">
          <Button asChild variant="ghost" size="icon-sm">
            <Link
              to={accountDetailPath(item.nomor_rekening, closingDate, actualDate)}
              aria-label={`Detail rekening ${item.nama_nasabah || item.nomor_rekening}`}
              title="Detail rekening"
            >
              <Eye size={15} aria-hidden="true" />
            </Link>
          </Button>
          <AccountVisitAction debtor={item} closingDate={closingDate} actualDate={actualDate} compact iconOnly />
        </div>
      },
    },
  ], [activeTab, actualDate, closingDate])

  const regions = data?.regions || { kabupaten_kota: [], kecamatan: [], desa: [] }
  const activeFilterCount = Number(closingDate !== defaultClosingDate)
    + Number(actualDate !== jakartaToday())
    + Number(kecamatanFilter !== 'all')
    + Number(desaFilter !== 'all')
    + Number(paymentStatus !== 'all')
    + Number(visitStatus !== 'all')

  function resetFilters() {
    setClosingDate(defaultClosingDate)
    setActualDate(jakartaToday())
    setKecamatanFilter('all')
    setDesaFilter('all')
    setPaymentStatus('all')
    setVisitStatus('all')
    setPage(1)
  }

  return (
    <div className="page-stack account-handle-page min-w-0">
      <PageHeader title={collectionNavigationLabels.accountHandle} />
      <Card className="collection-list-card account-handle-card w-full min-w-0">
        <CardHeader className="account-handle-card-header">
          <div className="account-handle-heading">
            <span className="account-handle-heading-icon"><BriefcaseBusiness size={16} aria-hidden="true" /></span>
            <div>
              <CardTitle>Rekening Hapus Buku</CardTitle>
              <CardDescription>Rekening yang dipetakan ke akun Anda</CardDescription>
            </div>
          </div>
        </CardHeader>

        <CardContent className="account-handle-content" aria-busy={state === 'loading'}>
          <div className="account-handle-toolbar">
            <div className="account-handle-toolbar-main">
              <div className="account-handle-search">
                <Search size={16} aria-hidden="true" />
                <Input value={searchInput} onChange={(event) => setSearchInput(event.target.value)} placeholder="Cari nama, rekening, atau alamat" aria-label="Cari rekening PH yang dipetakan" />
              </div>
              <CompactFilterPopover activeCount={activeFilterCount} onReset={resetFilters}>
                <div className="account-handle-filter-grid">
                  <div className="collection-office-filter-field">
                    <Label htmlFor="account-handle-closing">Closing</Label>
                    <Input id="account-handle-closing" type="date" value={closingDate} onChange={(event) => {
                      const nextClosing = event.target.value
                      setClosingDate(nextClosing)
                      setActualDate((current) => current <= nextClosing ? nextDate(nextClosing) : current)
                      setPage(1)
                    }} />
                  </div>
                  <div className="collection-office-filter-field">
                    <Label htmlFor="account-handle-actual">Actual</Label>
                    <Input id="account-handle-actual" type="date" min={nextDate(closingDate)} value={actualDate} onChange={(event) => { setActualDate(event.target.value); setPage(1) }} />
                  </div>
                  <div className="collection-office-filter-field">
                    <Label htmlFor="account-handle-kecamatan">Kecamatan</Label>
                    <FilterMenuSelect id="account-handle-kecamatan" ariaLabel="Filter kecamatan" value={kecamatanFilter} onValueChange={(value) => { setKecamatanFilter(value); setDesaFilter('all'); setPage(1) }} options={[{ value: 'all', label: 'Semua kecamatan' }, ...regions.kecamatan.map((value) => ({ value, label: value }))]} />
                  </div>
                  <div className="collection-office-filter-field">
                    <Label htmlFor="account-handle-desa">Desa</Label>
                    <FilterMenuSelect id="account-handle-desa" ariaLabel="Filter desa" value={desaFilter} onValueChange={(value) => { setDesaFilter(value); setPage(1) }} disabled={kecamatanFilter === 'all'} options={[{ value: 'all', label: 'Semua desa' }, ...regions.desa.map((value) => ({ value, label: value }))]} />
                  </div>
                  <div className="collection-office-filter-field">
                    <Label htmlFor="account-handle-payment">Status bayar</Label>
                    <FilterMenuSelect id="account-handle-payment" ariaLabel="Filter status pembayaran" value={paymentStatus} onValueChange={(value) => { setPaymentStatus(value); setPage(1) }} options={[{ value: 'all', label: 'Semua status' }, { value: 'paid', label: 'Sudah bayar' }, { value: 'unpaid', label: 'Belum bayar' }]} />
                  </div>
                  <div className="collection-office-filter-field">
                    <Label htmlFor="account-handle-visit">Status kunjungan</Label>
                    <FilterMenuSelect id="account-handle-visit" ariaLabel="Filter status kunjungan" value={visitStatus} onValueChange={(value) => { setVisitStatus(value); setPage(1) }} options={[{ value: 'all', label: 'Semua status' }, { value: 'visited', label: 'Sudah dikunjungi' }, { value: 'none', label: 'Belum dikunjungi' }]} />
                  </div>
                </div>
              </CompactFilterPopover>
            </div>
            <span className="account-handle-result-count" aria-live="polite">
              {state === 'ready' && pagination ? `${countFormatter.format(pagination.total_rows)} ${activeTab === 'promises' ? 'target janji' : 'rekening'}` : state === 'loading' ? 'Memuat rekening…' : ''}
            </span>
          </div>

          <Tabs value={activeTab} onValueChange={(value) => { setActiveTab(value as 'accounts' | 'promises'); setPage(1) }} className="account-handle-tabs">
            <TabsList variant="line" className="account-handle-tabs-list" aria-label="Daftar rekening dan janji bayar">
              <TabsTrigger value="accounts">Semua rekening</TabsTrigger>
              <TabsTrigger value="promises"><CalendarDays size={14} /> Janji bayar 7 hari ke depan</TabsTrigger>
            </TabsList>
            <TabsContent value={activeTab} className="account-handle-tabs-content">
              {state === 'loading' && <div className="account-handle-loading" role="status" aria-label="Memuat rekening PH">
                {Array.from({ length: 4 }, (_, index) => <div className="account-handle-skeleton" key={index}>
                  <div><Skeleton className="h-4 w-40" /><Skeleton className="mt-2 h-3 w-28" /></div>
                  <Skeleton className="h-3 w-full" />
                  <div className="account-handle-skeleton-metrics"><Skeleton className="h-10 w-full" /><Skeleton className="h-10 w-full" /></div>
                </div>)}
              </div>}

              {state === 'ready' && data && data.items.length > 0 && <>
                <DataTable
                  columns={columns}
                  data={data.items}
                  ariaLabel="Daftar rekening Hapus Buku"
                  className={`account-handle-table${activeTab === 'promises' ? ' is-promise-table' : ''}`}
                  paginationClassName="account-handle-pagination"
                  mobileCardMode="off"
                  pagination={pagination ? {
                    pageIndex: pagination.page - 1,
                    pageSize: 25,
                    pageCount: pagination.total_pages,
                    totalRows: pagination.total_rows,
                    onPageChange: (pageIndex) => setPage(pageIndex + 1),
                  } : undefined}
                />
                <div className="account-handle-mobile-results">{data.items.map((item) => <article key={`${item.kode_kantor}-${item.nomor_rekening}`} className="account-handle-mobile-card">
                  <div className="account-handle-mobile-heading">
                    <Link to={accountDetailPath(item.nomor_rekening, closingDate, actualDate)}>
                      <strong>{item.nama_nasabah || 'Nama tidak tersedia'}</strong>
                      <span>{item.nomor_rekening}</span>
                    </Link>
                    <Badge variant="outline" className={item.payment_status === 'paid' ? 'status-promise' : item.payment_status === 'unpaid' ? 'status-followup' : ''}>{item.payment_status === 'paid' ? 'Sudah bayar' : item.payment_status === 'unpaid' ? 'Belum bayar' : 'Belum tersedia'}</Badge>
                  </div>
                  <p className="account-handle-address">{[item.alamat, item.desa, item.kecamatan, item.kabupaten_kota].filter(Boolean).join(', ') || 'Alamat belum tersedia'}</p>
                  <div className="account-handle-mobile-metrics">
                    <div><span>Saldo PH</span><strong>{formatPhCurrency(item.saldo_ph)}</strong></div>
                    <div><span>Amount collect</span><strong>{formatPhCurrency(item.amount_call ?? null)}</strong><small>{formatPhDate(item.last_payment?.transaction_date ?? null)}</small></div>
                    <div><span>Status kunjungan</span><strong>{item.last_visit_status === 'contacted' ? 'Contacted' : item.last_visit_status === 'non_contacted' ? 'Non-contacted' : 'Belum ada'}</strong><small>{item.last_visit_code || 'Belum ada'}{item.last_visit_at ? ` · ${formatPhDate(item.last_visit_at.slice(0, 10))}` : ''}</small></div>
                    {activeTab === 'promises' && <>
                      <div><span>Janji bayar</span><strong>{item.last_promise_code || 'PTP'}</strong><small>{formatPhDate(item.last_promise_at)}</small></div>
                      <div><span>Nominal janji</span><strong>{formatPhCurrency(item.last_promise_amount ?? null)}</strong></div>
                    </>}
                  </div>
                  <div className="account-handle-mobile-actions">
                    <Button asChild size="sm" variant="outline"><Link to={accountDetailPath(item.nomor_rekening, closingDate, actualDate)}><FileText size={14} />Detail</Link></Button>
                    <AccountVisitAction debtor={item} closingDate={closingDate} actualDate={actualDate} compact />
                  </div>
                </article>)}</div>
              </>}

              {state === 'ready' && data?.items.length === 0 && <div className="account-handle-state">
                <BriefcaseBusiness size={20} aria-hidden="true" />
                <strong>{activeTab === 'promises' ? 'Belum ada janji bayar dalam 7 hari ke depan' : 'Belum ada rekening pada periode ini'}</strong>
                <p>{activeTab === 'promises' ? 'Janji bayar yang jatuh tempo setelah tanggal Actual akan muncul di sini.' : 'Periksa tanggal Closing atau Actual yang dipilih.'}</p>
              </div>}
            </TabsContent>
          </Tabs>

          {['error', 'forbidden', 'unauthorized', 'unavailable'].includes(state) && <div className="account-handle-state" role="alert">
            <ShieldAlert size={20} aria-hidden="true" />
            <strong>{state === 'forbidden' ? 'Belum ada mapping PH' : state === 'unauthorized' ? 'Sesi login berakhir' : state === 'unavailable' ? 'Data PH tidak tersedia' : 'Daftar gagal dimuat'}</strong>
            <p>{error}</p>
            {state !== 'forbidden' && state !== 'unavailable' && <Button size="sm" variant="outline" onClick={() => setReload((value) => value + 1)}>Coba lagi</Button>}
          </div>}

        </CardContent>
      </Card>
    </div>
  )
}
