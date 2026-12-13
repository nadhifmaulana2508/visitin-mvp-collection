import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Building2, CalendarDays, ChevronLeft, ChevronRight, Wallet } from 'lucide-react'
import { CompactFilterPopover } from '@/components/collection-office-filter'
import { CollectionSearchPopover } from '@/components/collection-toolbar-actions'
import { FilterMenuSelect } from '@/components/filter-menu-select'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { appContext } from '@/lib/app-context'
import { AoCreditPortfolioApiError, loadAoCreditPortfolio, type AoCreditPortfolioResponse } from '@/lib/ao-credit-portfolio-api'

type RequestState = 'loading' | 'ready' | 'error' | 'forbidden' | 'unauthorized' | 'unavailable'

function localDate(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

function defaultClosingMonth() {
  const now = new Date()
  return `${now.getFullYear() - (now.getMonth() === 0 ? 1 : 0)}-${String(now.getMonth() === 0 ? 12 : now.getMonth()).padStart(2, '0')}`
}

function closingDateFromMonth(value: string) {
  const [year, month] = value.split('-').map(Number)
  if (!year || !month || month < 1 || month > 12) return ''
  return localDate(new Date(year, month, 0))
}

function formatCurrency(value: number | string | null | undefined) {
  const amount = Number(value || 0)
  return new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(Number.isFinite(amount) ? amount : 0)
}

function formatDate(value: string | null | undefined) {
  if (!value) return '—'
  const [year, month, day] = value.slice(0, 10).split('-').map(Number)
  if (!year || !month || !day) return '—'
  return new Intl.DateTimeFormat('id-ID', { day: '2-digit', month: 'short', year: 'numeric' }).format(new Date(year, month - 1, day))
}

function statusVariant(status: string | null | undefined): 'default' | 'secondary' | 'outline' | 'destructive' {
  if (status?.includes('FLOW')) return 'destructive'
  if (status === 'LUNAS' || status?.includes('BTC')) return 'secondary'
  return 'outline'
}

export function CollectionScPortfolioPage() {
  const basePath = (appContext?.basePath || '').replace(/\/$/, '')
  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [closingMonth, setClosingMonth] = useState(defaultClosingMonth)
  const [harianDate, setHarianDate] = useState(() => localDate(new Date()))
  const [office, setOffice] = useState('all')
  const [page, setPage] = useState(1)
  const [state, setState] = useState<RequestState>('loading')
  const [errorMessage, setErrorMessage] = useState('')
  const [data, setData] = useState<AoCreditPortfolioResponse | null>(null)

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search.trim()), 250)
    return () => window.clearTimeout(timer)
  }, [search])

  const paramsKey = useMemo(() => {
    const params = new URLSearchParams({
      closing_date: closingDateFromMonth(closingMonth),
      harian_date: harianDate,
      page: String(page),
      limit: '20',
    })
    if (debouncedSearch) params.set('search', debouncedSearch)
    if (office !== 'all') params.set('kode_kantor', office)
    return params.toString()
  }, [closingMonth, harianDate, page, debouncedSearch, office])

  useEffect(() => {
    const controller = new AbortController()
    setState('loading')
    setErrorMessage('')
    loadAoCreditPortfolio(basePath, new URLSearchParams(paramsKey), controller.signal)
      .then((result) => {
        setData(result)
        setState('ready')
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === 'AbortError') return
        if (error instanceof AoCreditPortfolioApiError && error.status === 401) {
          setState('unauthorized')
          setErrorMessage('Sesi login sudah berakhir. Silakan masuk kembali.')
          return
        }
        if (error instanceof AoCreditPortfolioApiError && error.status === 403) {
          setState('forbidden')
          setErrorMessage(error.message)
          return
        }
        if (error instanceof AoCreditPortfolioApiError && error.status === 503) {
          setState('unavailable')
          setErrorMessage(error.message)
          return
        }
        setState('error')
        setErrorMessage(error instanceof Error ? error.message : 'Kelolaan AO Kredit gagal dimuat.')
      })
    return () => controller.abort()
  }, [basePath, paramsKey])

  const closingDate = closingDateFromMonth(closingMonth)
  const pagination = data?.pagination
  function resetFilters() {
    setClosingMonth(defaultClosingMonth())
    setHarianDate(localDate(new Date()))
    setOffice('all')
    setPage(1)
  }

  return <div className="page-stack sc-portfolio-page">
    <div className="sc-portfolio-summary">
      <SummaryCard icon={<Building2 size={15} />} label="Total rekening" value={data ? new Intl.NumberFormat('id-ID').format(data.summary.total_noa) : '—'} />
      <SummaryCard icon={<Wallet size={15} />} label="Baki debet · closing" value={data ? formatCurrency(data.summary.total_bd_closing) : '—'} />
      <SummaryCard icon={<Wallet size={15} />} label="Total tunggakan · harian" value={data ? formatCurrency(data.summary.total_totung_skrg) : '—'} />
      <SummaryCard icon={<CalendarDays size={15} />} label="Run off pokok" value={data ? `${data.summary.run_off_percent}%` : '—'} />
    </div>

    <Card className="panel-card sc-portfolio-card">
      <CardHeader className="sc-portfolio-header"><CardDescription>Closing {formatDate(closingDate)} · angsuran &gt; Closing sampai {formatDate(harianDate)} · posisi harian {formatDate(harianDate)}</CardDescription>{data && <Badge variant="outline">{data.filters.periode_bulan}</Badge>}</CardHeader>
      <CardContent className="sc-portfolio-content">
        <div className="sc-portfolio-filters">
          <span className="sc-portfolio-result">{data ? `${new Intl.NumberFormat('id-ID').format(data.pagination.total)} rekening` : state === 'loading' ? 'Memuat…' : ''}</span>
          <div className="collection-toolbar-actions">
            <CollectionSearchPopover value={search} onChange={(value) => { setSearch(value); setPage(1) }} label="Cari rekening SC" placeholder="Cari nama atau nomor rekening" />
            <CompactFilterPopover
              activeCount={Number(closingMonth !== defaultClosingMonth()) + Number(harianDate !== localDate(new Date())) + Number(office !== 'all')}
              onReset={resetFilters}
            >
              <div className="collection-filter-extra-grid">
                <label className="ph-created-filter"><span>Closing · akhir bulan</span><Input type="month" aria-label="Periode closing" value={closingMonth} onChange={(event) => { setClosingMonth(event.target.value); setPage(1) }} /></label>
                <label className="ph-created-filter"><span>Actual (Harian)</span><Input type="date" aria-label="Tanggal posisi harian" value={harianDate} onChange={(event) => { setHarianDate(event.target.value); setPage(1) }} /></label>
              </div>
              <div className="collection-office-filter-field">
                <Label htmlFor="sc-office-filter">Kantor</Label>
                <FilterMenuSelect
                  id="sc-office-filter"
                  ariaLabel="Filter kantor"
                  value={office}
                  onValueChange={(value) => { setOffice(value); setPage(1) }}
                  className="sc-office-filter"
                  options={[
                    { value: 'all', label: 'Semua kantor' },
                    ...(data?.offices || []).map((item) => ({ value: item.kode_kantor, label: `${item.kode_kantor} · ${item.nama_kantor}` })),
                  ]}
                />
              </div>
            </CompactFilterPopover>
          </div>
        </div>

        {state === 'loading' && <div className="sc-portfolio-state" role="status">Memuat kelolaan sesuai filter…</div>}
        {state !== 'loading' && state !== 'ready' && <div className="sc-portfolio-state" role="alert"><strong>{state === 'forbidden' ? 'Akses tidak tersedia' : state === 'unauthorized' ? 'Login diperlukan' : state === 'unavailable' ? 'Sumber data belum tersedia' : 'Data gagal dimuat'}</strong><span>{errorMessage}</span></div>}
        {state === 'ready' && data && !data.items.length && <div className="sc-portfolio-state"><strong>Tidak ada rekening untuk filter ini</strong><span>Periksa tanggal closing, tanggal harian, kantor, atau pencarian.</span></div>}
        {state === 'ready' && data && data.items.length > 0 && <>
          <div className="sc-portfolio-table-wrap"><Table><TableHeader><TableRow><TableHead>Debitur / rekening</TableHead><TableHead>Kantor / AO</TableHead><TableHead>Saldo closing</TableHead><TableHead>DPD closing</TableHead><TableHead>Saldo harian</TableHead><TableHead>Tunggakan harian</TableHead><TableHead>Pergerakan</TableHead></TableRow></TableHeader><TableBody>{data.items.map((item) => <TableRow key={`${item.kode_kantor}:${item.no_rekening}`}><TableCell><strong className="sc-portfolio-debtor">{item.nama_nasabah || 'Nama tidak tersedia'}</strong><small className="sc-portfolio-secondary">{item.no_rekening}</small></TableCell><TableCell><span>{item.kode_kantor} · {item.branch_name || 'Kantor'}</span><small className="sc-portfolio-secondary">{item.nama_ao || item.kode_ao || 'AO belum tercatat'}</small></TableCell><TableCell>{formatCurrency(item.bd_closing)}</TableCell><TableCell>{Number(item.dpd_closing || 0)} hari</TableCell><TableCell>{formatCurrency(item.bd_sekarang)}</TableCell><TableCell>{formatCurrency(item.totung_skrg)}</TableCell><TableCell><Badge variant={statusVariant(item.pergerakan_status)}>{item.pergerakan_status || '—'}</Badge></TableCell></TableRow>)}</TableBody></Table></div>
          <div className="sc-portfolio-mobile-list">{data.items.map((item) => <article className="sc-portfolio-mobile-card" key={`${item.kode_kantor}:${item.no_rekening}`}><div><strong>{item.nama_nasabah || 'Nama tidak tersedia'}</strong><span>{item.no_rekening}</span></div><Badge variant={statusVariant(item.pergerakan_status)}>{item.pergerakan_status || '—'}</Badge><div><span>Kantor</span><strong>{item.kode_kantor} · {item.branch_name || 'Kantor'}</strong></div><div><span>AO Kredit</span><strong>{item.nama_ao || item.kode_ao || '—'}</strong></div><div><span>Saldo closing · {Number(item.dpd_closing || 0)} hari</span><strong>{formatCurrency(item.bd_closing)}</strong></div><div><span>Saldo harian · {Number(item.dpd_sekarang || 0)} hari</span><strong>{formatCurrency(item.bd_sekarang)}</strong></div><div><span>Tunggakan harian</span><strong>{formatCurrency(item.totung_skrg)}</strong></div></article>)}</div>
          {pagination && pagination.total_pages > 1 && <div className="sc-portfolio-pagination"><span>Halaman {pagination.page} dari {pagination.total_pages} · {pagination.total} rekening</span><div><Button variant="outline" size="sm" disabled={pagination.page <= 1} onClick={() => setPage((current) => current - 1)}><ChevronLeft size={15} /> Sebelumnya</Button><Button variant="outline" size="sm" disabled={pagination.page >= pagination.total_pages} onClick={() => setPage((current) => current + 1)}>Berikutnya <ChevronRight size={15} /></Button></div></div>}
        </>}
      </CardContent>
    </Card>
  </div>
}

function SummaryCard({ icon, label, value }: { icon: ReactNode; label: string; value: string }) {
  return <Card className="summary-mini sc-summary-card"><CardContent><span className="summary-mini-icon">{icon}</span><span className="summary-mini-label">{label}</span><strong>{value}</strong></CardContent></Card>
}
