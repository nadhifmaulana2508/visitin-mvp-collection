import { useEffect, useState } from 'react'
import { BriefcaseBusiness, ChevronLeft, ChevronRight, FileText, Plus, Search, ShieldAlert } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { appContext } from '@/lib/app-context'
import { formatPhCurrency, formatPhDate, isPhBalanceSettled, phVisitBlockedReason, type PhDebtor, type PhListResponse } from '@/lib/collection-ph-api'

type ApiEnvelope = { status: number; message?: string; data?: PhListResponse | null }
type LoadState = 'loading' | 'ready' | 'error' | 'forbidden' | 'unauthorized' | 'unavailable'

const countFormatter = new Intl.NumberFormat('id-ID')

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

function accountDetailPath(account: string, closingDate: string, actualDate: string) {
  const query = new URLSearchParams({ created: closingDate, actual_date: actualDate })
  return `/account-handle/ph/${encodeURIComponent(account)}?${query.toString()}`
}

function newVisitPath(account: string, closingDate: string, actualDate: string) {
  const query = new URLSearchParams({ created: closingDate, actual_date: actualDate })
  return `/account-handle/ph/${encodeURIComponent(account)}/kunjungan/new?${query.toString()}`
}

function AccountVisitAction({ debtor, closingDate, actualDate, compact = false }: {
  debtor: Pick<PhDebtor, 'nomor_rekening' | 'saldo_ph'>
  closingDate: string
  actualDate: string
  compact?: boolean
}) {
  const reason = phVisitBlockedReason(debtor.saldo_ph)
  if (reason) {
    const label = isPhBalanceSettled(debtor.saldo_ph) ? 'Saldo lunas' : 'Saldo belum tersedia'
    return compact
      ? <Button type="button" size="sm" variant="outline" disabled title={reason}>{label}</Button>
      : <span className="text-xs text-muted-foreground" title={reason}>{label}</span>
  }

  return compact
    ? <Button asChild size="sm"><Link to={newVisitPath(debtor.nomor_rekening, closingDate, actualDate)}><Plus size={14} />Catat kunjungan</Link></Button>
    : <Link className="text-primary hover:underline" to={newVisitPath(debtor.nomor_rekening, closingDate, actualDate)}>Catat kunjungan</Link>
}

export function AccountHandlePage() {
  const basePath = (appContext?.basePath || '').replace(/\/$/, '')
  const [closingDate, setClosingDate] = useState('2026-11-30')
  const [actualDate, setActualDate] = useState(jakartaToday)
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
  }, [actualDate, basePath, closingDate, page, reload, search])

  const pagination = data?.pagination

  return (
    <div className="page-stack account-handle-page min-w-0">
      <Card className="collection-list-card account-handle-card w-full min-w-0">
        <CardHeader className="account-handle-card-header">
          <div className="account-handle-heading">
            <span className="account-handle-heading-icon"><BriefcaseBusiness size={16} aria-hidden="true" /></span>
            <div>
              <CardTitle>Rekening Hapus Buku</CardTitle>
              <CardDescription>Rekening yang dipetakan ke akun Anda</CardDescription>
            </div>
          </div>
          <div className="account-handle-date-filters">
            <label className="account-handle-date-field">Closing
              <Input type="date" value={closingDate} onChange={(event) => {
                const nextClosing = event.target.value
                setClosingDate(nextClosing)
                setActualDate((current) => current <= nextClosing ? nextDate(nextClosing) : current)
                setPage(1)
              }} />
            </label>
            <label className="account-handle-date-field">Actual
              <Input type="date" min={nextDate(closingDate)} value={actualDate} onChange={(event) => { setActualDate(event.target.value); setPage(1) }} />
            </label>
          </div>
        </CardHeader>

        <CardContent className="account-handle-content" aria-busy={state === 'loading'}>
          <div className="account-handle-toolbar">
            <div className="account-handle-search">
              <Search size={16} aria-hidden="true" />
              <Input value={searchInput} onChange={(event) => setSearchInput(event.target.value)} placeholder="Cari nama, rekening, atau alamat" aria-label="Cari rekening PH yang dipetakan" />
            </div>
            <span className="account-handle-result-count" aria-live="polite">
              {state === 'ready' && pagination ? `${countFormatter.format(pagination.total_rows)} rekening` : state === 'loading' ? 'Memuat rekening…' : ''}
            </span>
          </div>

          {state === 'loading' && <div className="account-handle-loading" role="status" aria-label="Memuat rekening PH">
            {Array.from({ length: 4 }, (_, index) => <div className="account-handle-skeleton" key={index}>
              <div><Skeleton className="h-4 w-40" /><Skeleton className="mt-2 h-3 w-28" /></div>
              <Skeleton className="h-3 w-full" />
              <div className="account-handle-skeleton-metrics"><Skeleton className="h-10 w-full" /><Skeleton className="h-10 w-full" /></div>
            </div>)}
          </div>}

          {state === 'ready' && data && data.items.length > 0 && <>
            <div className="account-handle-table" role="region" aria-label="Daftar rekening Hapus Buku" tabIndex={0}>
              <Table>
                <TableHeader><TableRow>
                  <TableHead>Debitur / rekening</TableHead>
                  <TableHead>Alamat</TableHead>
                  <TableHead className="text-right">Saldo PH</TableHead>
                  <TableHead className="text-right">Amount collect</TableHead>
                  <TableHead>Status bayar</TableHead>
                  <TableHead>Status kunjungan</TableHead>
                </TableRow></TableHeader>
                <TableBody>{data.items.map((item) => <TableRow key={`${item.kode_kantor}-${item.nomor_rekening}`}>
                  <TableCell>
                    <strong className="block truncate font-medium text-foreground">{item.nama_nasabah || 'Nama tidak tersedia'}</strong>
                    <span className="block truncate text-xs text-muted-foreground">{item.nomor_rekening}</span>
                    <div className="mt-1 flex flex-wrap gap-x-3 text-xs">
                      <Link className="text-primary hover:underline" to={accountDetailPath(item.nomor_rekening, closingDate, actualDate)}>Detail</Link>
                      <AccountVisitAction debtor={item} closingDate={closingDate} actualDate={actualDate} />
                    </div>
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground"><span className="line-clamp-2" title={[item.alamat, item.desa, item.kecamatan, item.kabupaten_kota].filter(Boolean).join(', ')}>{[item.alamat, item.desa, item.kecamatan, item.kabupaten_kota].filter(Boolean).join(', ') || 'Alamat belum tersedia'}</span></TableCell>
                  <TableCell className="whitespace-nowrap text-right font-medium">{formatPhCurrency(item.saldo_ph)}</TableCell>
                  <TableCell className="whitespace-nowrap text-right">{formatPhCurrency(item.amount_call ?? null)}<span className="block text-xs text-muted-foreground">{formatPhDate(item.last_payment?.transaction_date ?? null)}</span></TableCell>
                  <TableCell><Badge variant="outline" className={item.payment_status === 'paid' ? 'status-promise' : item.payment_status === 'unpaid' ? 'status-followup' : ''}>{item.payment_status === 'paid' ? 'Sudah bayar' : item.payment_status === 'unpaid' ? 'Belum bayar' : 'Belum tersedia'}</Badge></TableCell>
                  <TableCell><span className="block">{item.last_visit_status === 'contacted' ? 'Contacted' : item.last_visit_status === 'non_contacted' ? 'Non-contacted' : 'Belum ada'}</span><span className="text-xs text-muted-foreground">{item.last_visit_code || '—'}{item.last_visit_at ? ` · ${formatPhDate(item.last_visit_at.slice(0, 10))}` : ''}</span></TableCell>
                </TableRow>)}</TableBody>
              </Table>
            </div>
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
              </div>
              <div className="account-handle-mobile-actions">
                <Button asChild size="sm" variant="outline"><Link to={accountDetailPath(item.nomor_rekening, closingDate, actualDate)}><FileText size={14} />Detail</Link></Button>
                <AccountVisitAction debtor={item} closingDate={closingDate} actualDate={actualDate} compact />
              </div>
            </article>)}</div>
          </>}

          {state === 'ready' && data?.items.length === 0 && <div className="account-handle-state">
            <BriefcaseBusiness size={20} aria-hidden="true" />
            <strong>Belum ada rekening pada periode ini</strong>
            <p>Periksa tanggal Closing atau Actual yang dipilih.</p>
          </div>}

          {['error', 'forbidden', 'unauthorized', 'unavailable'].includes(state) && <div className="account-handle-state" role="alert">
            <ShieldAlert size={20} aria-hidden="true" />
            <strong>{state === 'forbidden' ? 'Belum ada mapping PH' : state === 'unauthorized' ? 'Sesi login berakhir' : state === 'unavailable' ? 'Data PH tidak tersedia' : 'Daftar gagal dimuat'}</strong>
            <p>{error}</p>
            {state !== 'forbidden' && state !== 'unavailable' && <Button size="sm" variant="outline" onClick={() => setReload((value) => value + 1)}>Coba lagi</Button>}
          </div>}

          {state === 'ready' && pagination && pagination.total_rows > 0 && <div className="account-handle-pagination">
            <span>Halaman {pagination.page} dari {pagination.total_pages}</span>
            <div>
              <Button variant="outline" size="sm" disabled={pagination.page <= 1} onClick={() => setPage((value) => Math.max(1, value - 1))}><ChevronLeft size={15} />Sebelumnya</Button>
              <Button variant="outline" size="sm" disabled={pagination.page >= pagination.total_pages} onClick={() => setPage((value) => Math.min(pagination.total_pages, value + 1))}>Berikutnya<ChevronRight size={15} /></Button>
            </div>
          </div>}
        </CardContent>
      </Card>
    </div>
  )
}
