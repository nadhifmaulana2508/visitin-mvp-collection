import { useEffect, useState } from 'react'
import { BriefcaseBusiness, ChevronLeft, ChevronRight, Search, ShieldAlert } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { appContext } from '@/lib/app-context'
import { formatPhCurrency, formatPhDate, type PhListResponse } from '@/lib/collection-ph-api'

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

    fetch(`${basePath}/api/?${params.toString()}`, {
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
      <Tabs defaultValue="ph" className="w-full">
        <TabsList variant="line" className="h-10 justify-start rounded-none border-b bg-transparent p-0">
          <TabsTrigger value="sc" disabled className="max-w-24 px-5">SC</TabsTrigger>
          <TabsTrigger value="fe" disabled className="max-w-24 px-5">FE</TabsTrigger>
          <TabsTrigger value="be" disabled className="max-w-24 px-5">BE</TabsTrigger>
          <TabsTrigger value="ph" className="max-w-24 px-5">PH</TabsTrigger>
        </TabsList>
        <TabsContent value="ph" className="mt-4 w-full min-w-0">
          <Card className="collection-list-card w-full min-w-0">
            <CardContent className="min-w-0 space-y-4 p-4 sm:p-5">
              <div className="flex min-w-0 flex-wrap items-center justify-between gap-3 border-b pb-3">
                <div className="flex min-w-0 items-center gap-2 text-sm text-muted-foreground">
                  <BriefcaseBusiness size={15} aria-hidden="true" />
                  <span>Rekening Hapus Buku yang dipetakan ke Anda</span>
                </div>
                <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2 text-xs text-muted-foreground">
                  <label className="flex items-center gap-2">Closing
                    <Input type="date" value={closingDate} onChange={(event) => {
                      const nextClosing = event.target.value
                      setClosingDate(nextClosing)
                      setActualDate((current) => current <= nextClosing ? nextDate(nextClosing) : current)
                      setPage(1)
                    }} className="h-8 w-36" />
                  </label>
                  <label className="flex items-center gap-2">Actual
                    <Input type="date" min={nextDate(closingDate)} value={actualDate} onChange={(event) => { setActualDate(event.target.value); setPage(1) }} className="h-8 w-36" />
                  </label>
                </div>
              </div>

              <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
                <div className="relative min-w-56 flex-1 sm:max-w-md">
                  <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                  <Input value={searchInput} onChange={(event) => setSearchInput(event.target.value)} placeholder="Cari nama, rekening, atau alamat" className="pl-9" aria-label="Cari rekening PH yang dipetakan" />
                </div>
                <span className="text-sm text-muted-foreground" aria-live="polite">
                  {state === 'ready' && pagination ? `${countFormatter.format(pagination.total_rows)} rekening` : state === 'loading' ? 'Memuat rekening…' : ''}
                </span>
              </div>

              {state === 'loading' && <div className="space-y-3 py-2" role="status" aria-label="Memuat rekening PH">
                {Array.from({ length: 4 }, (_, index) => <Skeleton key={index} className="h-14 w-full" />)}
              </div>}

              {state === 'ready' && data && data.items.length > 0 && <>
                <div className="account-handle-table hidden w-full min-w-0 overflow-x-auto rounded-md border md:block">
                  <Table className="w-full min-w-[980px] table-fixed">
                    <TableHeader><TableRow>
                      <TableHead className="w-[190px]">Debitur / rekening</TableHead>
                      <TableHead className="w-[300px]">Alamat</TableHead>
                      <TableHead className="w-[115px] text-right">Saldo PH</TableHead>
                      <TableHead className="w-[135px] text-right">Amount collect</TableHead>
                      <TableHead className="w-[120px]">Status bayar</TableHead>
                      <TableHead className="w-[170px]">Status kunjungan</TableHead>
                    </TableRow></TableHeader>
                    <TableBody>{data.items.map((item) => <TableRow key={`${item.kode_kantor}-${item.nomor_rekening}`}>
                      <TableCell className="max-w-0 whitespace-normal"><strong className="block truncate font-medium text-foreground">{item.nama_nasabah || 'Nama tidak tersedia'}</strong><span className="block truncate text-xs text-muted-foreground">{item.nomor_rekening}</span><div className="mt-1 flex flex-wrap gap-x-3 text-xs"><Link className="text-primary hover:underline" to={accountDetailPath(item.nomor_rekening, closingDate, actualDate)}>Detail</Link><Link className="text-primary hover:underline" to={newVisitPath(item.nomor_rekening, closingDate, actualDate)}>Catat kunjungan</Link></div></TableCell>
                      <TableCell className="max-w-0 whitespace-normal break-words text-xs text-muted-foreground"><span className="line-clamp-2" title={[item.alamat, item.desa, item.kecamatan, item.kabupaten_kota].filter(Boolean).join(', ')}>{[item.alamat, item.desa, item.kecamatan, item.kabupaten_kota].filter(Boolean).join(', ') || 'Alamat belum tersedia'}</span></TableCell>
                      <TableCell className="whitespace-nowrap text-right font-medium">{formatPhCurrency(item.saldo_ph)}</TableCell>
                      <TableCell className="whitespace-nowrap text-right">{formatPhCurrency(item.amount_call ?? null)}<span className="block text-xs text-muted-foreground">{formatPhDate(item.last_payment?.transaction_date ?? null)}</span></TableCell>
                      <TableCell className="whitespace-normal"><Badge variant="outline" className={item.payment_status === 'paid' ? 'status-promise' : item.payment_status === 'unpaid' ? 'status-followup' : ''}>{item.payment_status === 'paid' ? 'Sudah bayar' : item.payment_status === 'unpaid' ? 'Belum bayar' : 'Belum tersedia'}</Badge></TableCell>
                      <TableCell className="whitespace-normal"><span className="block">{item.last_visit_status === 'contacted' ? 'Contacted' : item.last_visit_status === 'non_contacted' ? 'Non-contacted' : 'Belum ada'}</span><span className="text-xs text-muted-foreground">{item.last_visit_code || '—'}{item.last_visit_at ? ` · ${formatPhDate(item.last_visit_at.slice(0, 10))}` : ''}</span></TableCell>
                    </TableRow>)}</TableBody>
                  </Table>
                </div>
                <div className="min-w-0 space-y-2 md:hidden">{data.items.map((item) => <article key={`${item.kode_kantor}-${item.nomor_rekening}`} className="min-w-0 rounded-md border p-3">
                  <Link to={accountDetailPath(item.nomor_rekening, closingDate, actualDate)} className="block min-w-0"><strong className="block truncate text-sm text-foreground">{item.nama_nasabah || 'Nama tidak tersedia'}</strong><span className="text-xs text-muted-foreground">{item.nomor_rekening}</span></Link>
                  <p className="mt-2 line-clamp-2 text-xs text-muted-foreground">{[item.alamat, item.desa, item.kecamatan, item.kabupaten_kota].filter(Boolean).join(', ') || 'Alamat belum tersedia'}</p>
                  <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                    <span className="text-muted-foreground">Saldo PH<strong className="mt-1 block text-foreground">{formatPhCurrency(item.saldo_ph)}</strong></span>
                    <span className="text-muted-foreground">Amount collect<strong className="mt-1 block text-foreground">{formatPhCurrency(item.amount_call ?? null)}</strong></span>
                    <span className="text-muted-foreground">Status bayar<strong className="mt-1 block text-foreground">{item.payment_status === 'paid' ? 'Sudah bayar' : item.payment_status === 'unpaid' ? 'Belum bayar' : 'Belum tersedia'}</strong></span>
                    <span className="text-muted-foreground">Kunjungan<strong className="mt-1 block text-foreground">{item.last_visit_code || 'Belum ada'} · {item.visit_frequency}×</strong></span>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2"><Link className="inline-flex min-h-9 items-center rounded-md border px-3 text-xs font-medium" to={accountDetailPath(item.nomor_rekening, closingDate, actualDate)}>Buka detail</Link><Link className="inline-flex min-h-9 items-center rounded-md bg-primary px-3 text-xs font-medium text-primary-foreground" to={newVisitPath(item.nomor_rekening, closingDate, actualDate)}>Catat kunjungan</Link></div>
                </article>)}</div>
              </>}

              {state === 'ready' && data?.items.length === 0 && <div className="grid min-h-48 place-items-center text-center">
                <div><BriefcaseBusiness className="mx-auto mb-2 text-muted-foreground" size={20} /><strong className="text-sm">Belum ada rekening pada periode ini</strong><p className="mt-1 text-sm text-muted-foreground">Periksa tanggal Closing atau Actual yang dipilih.</p></div>
              </div>}

              {['error', 'forbidden', 'unauthorized', 'unavailable'].includes(state) && <div className="grid min-h-48 place-items-center text-center" role="alert">
                <div><ShieldAlert className="mx-auto mb-2 text-muted-foreground" size={20} /><strong className="text-sm">{state === 'forbidden' ? 'Belum ada mapping PH' : state === 'unauthorized' ? 'Sesi login berakhir' : state === 'unavailable' ? 'Data PH tidak tersedia' : 'Daftar gagal dimuat'}</strong><p className="mt-1 max-w-md text-sm text-muted-foreground">{error}</p>{state !== 'forbidden' && state !== 'unavailable' && <Button className="mt-3" size="sm" variant="outline" onClick={() => setReload((value) => value + 1)}>Coba lagi</Button>}</div>
              </div>}

              {state === 'ready' && pagination && pagination.total_rows > 0 && <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-3">
                <span className="text-xs text-muted-foreground">Halaman {pagination.page} dari {pagination.total_pages}</span>
                <div className="flex items-center gap-2">
                  <Button variant="outline" size="sm" disabled={pagination.page <= 1} onClick={() => setPage((value) => Math.max(1, value - 1))}><ChevronLeft size={15} />Sebelumnya</Button>
                  <Button variant="outline" size="sm" disabled={pagination.page >= pagination.total_pages} onClick={() => setPage((value) => Math.min(pagination.total_pages, value + 1))}>Berikutnya<ChevronRight size={15} /></Button>
                </div>
              </div>}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  )
}
