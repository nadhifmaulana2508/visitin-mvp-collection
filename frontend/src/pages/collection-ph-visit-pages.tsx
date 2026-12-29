import { useEffect, useMemo, useRef, useState, type ComponentProps, type FormEvent, type PointerEvent as ReactPointerEvent } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { CollectionFiltersPopover } from '@/components/collection-office-filter'
import { FilterMenuSelect } from '@/components/filter-menu-select'
import { CollectionVisitActionBadge } from '@/components/collection-visit-action-badge'
import { VisitinKpis, type VisitinKpiItem } from '@/components/visitin-kpis'
import { VisitinTable, type DataTableDateRange, type DataTableServerColumnFilter, type DataTableServerSorting } from '@/components/data-table'
import { PageHeader } from '@/components/page-header'
import { collectionNavigationLabels } from '@/components/collection-navigation'
import {
  ArrowLeft,
  ArrowRight,
  ArrowDown,
  ArrowUp,
  CalendarClock,
  Camera,
  Check,
  CreditCard,
  ChevronLeft,
  ChevronRight,
  Download,
  FileImage,
  MapPin,
  Minus,
  MapPinned,
  Navigation,
  Plus,
  Search,
  ShieldAlert,
  ShieldX,
  SwitchCamera,
  Upload,
  UserRound,
  Wallet,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
import { Select, SelectContent as SelectContentBase, SelectGroup, SelectItem, SelectLabel, SelectSeparator, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'
import type { ColumnDef } from '@tanstack/react-table'
import { appContext } from '@/lib/app-context'
import { clearPhDebtorCache, formatPhCurrency, formatPhDate, isPhBalanceSettled, loadPhDebtor, phVisitBlockedReason, PhApiError, type PhDebtor } from '@/lib/collection-ph-api'
import { createPhVisit, exportPhVisitRecapExcel, loadPhVisit, loadPhVisitActionCatalog, loadPhVisitHistory, loadPhVisits, loadPhVisitSummary, phVisitPhotoUrl, PhVisitApiError, type PhVisit, type PhVisitAction, type PhVisitHistoryResponse, type PhVisitListResponse, type PhVisitPersonOption, type PhVisitSummaryResponse } from '@/lib/collection-ph-visit-api'
import { loadPhPromises, type PhPromiseItem } from '@/lib/collection-ph-promise-api'
import { compressPhoto, isSupportedVisitPhoto, maxVisitSourcePhotoBytes } from '@/lib/visit-photo'

const actionCodes = [
  { value: 'ALM', label: 'ALM · Almarhum' },
  { value: 'PBD', label: 'PBD · Pasang Badan' },
  { value: 'KSS', label: 'KSS · Kasus' },
  { value: 'BCN', label: 'BCN · Bencana' },
  { value: 'SKT', label: 'SKT · Sakit' },
  { value: 'JJA', label: 'JJA · Janji Jual Aset' },
  { value: 'JJJ', label: 'JJJ · Janji Jual Jaminan' },
  { value: 'RES', label: 'RES · Restruktur' },
  { value: 'HPR', label: 'HPR · Proses Hukum' },
  { value: 'PTP', label: 'PTP · Promise to Pay' },
  { value: 'PET', label: 'PET · Pick up Promise Taken' },
  { value: 'PPK', label: 'PPK · Pick up Payment Collected' },
  { value: 'LNS', label: 'LNS · Pelunasan' },
  { value: 'FRD', label: 'FRD · Fraud' },
  { value: 'ARA', label: 'ARA · Alamat Salah sejak Awal' },
  { value: 'CRA', label: 'CRA · Cerai' },
  { value: 'PHD', label: 'PHD · Pindah' },
  { value: 'RKS', label: 'RKS · Rumah Kosong' },
  { value: 'SKP', label: 'SKP · Skip' },
]

const locations = ['Rumah', 'Tempat Usaha', 'Kantor']
const sortableVisitColumnIds = new Set(['visitDate', 'debtor', 'account', 'promiseAmount', 'amountCall', 'phBalance', 'author'])
const actionTypes = ['Kunjungan', 'Telepon', 'Lainnya']
const fallbackPeopleMetOptions: PhVisitPersonOption[] = [
  { value: 'Debitur', label: 'Debitur', hint: null },
  { value: 'Ibu', label: 'Ibu', hint: null },
  { value: 'Bapak', label: 'Bapak', hint: null },
  { value: 'Pasangan', label: 'Pasangan', hint: null },
  { value: 'Tetangga', label: 'Tetangga', hint: null },
  { value: 'Tidak Ada', label: 'Tidak Ada', hint: null },
  { value: 'Kerabat/Famili', label: 'Kerabat/Famili', hint: null },
  { value: 'Pemilik Agunan', label: 'Pemilik Agunan', hint: 'Pemilik agunan dapat berbeda dengan debitur.' },
]
type SavedPhVisitContact = { key: string; relation: string; name: string; phone: string | null }
const promiseCodes = new Set(['PTP', 'PET', 'PPK', 'LNS', 'RES'])
const countFormatter = new Intl.NumberFormat('id-ID')
const phVisitSelectCollisionPadding = { top: 72, right: 12, bottom: 12, left: 12 }
const SelectContent = (props: ComponentProps<typeof SelectContentBase>) => (
  <SelectContentBase collisionPadding={phVisitSelectCollisionPadding} {...props} />
)
const integerAmountFormatter = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 })

function formatIntegerAmountInput(value: string) {
  const digits = value.replace(/\D/g, '')
  return digits ? integerAmountFormatter.format(BigInt(digits)) : ''
}

function parseIntegerAmountInput(value: string) {
  return value.replace(/\D/g, '')
}

function accountPath(account: string, assignedOnly = false) {
  return assignedOnly
    ? `/hapus-buku/account-handle/ph/${encodeURIComponent(account)}`
    : `/hapus-buku/${encodeURIComponent(account)}`
}

function withRangeQuery(path: string, rangeQuery: string) {
  return rangeQuery ? `${path}?${rangeQuery}` : path
}

function visitPath(visit: PhVisit, rangeQuery = '', assignedOnly = false) {
  return withRangeQuery(`${accountPath(visit.account, assignedOnly)}/kunjungan/${encodeURIComponent(visit.id)}`, rangeQuery)
}

function formatDateTime(value: string) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short' }).format(date)
}

function compactAddress(value: string | null | undefined, maxLength = 20) {
  const address = value?.trim() || ''
  const characters = Array.from(address)
  return characters.length > maxLength
    ? `${characters.slice(0, maxLength - 1).join('').trimEnd()}…`
    : address
}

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

function shiftIsoDate(value: string, amount: number, unit: 'day' | 'month' | 'year') {
  const [year, month, day] = value.split('-').map(Number)
  if (unit === 'day') return new Date(Date.UTC(year, month - 1, day + amount)).toISOString().slice(0, 10)
  const target = unit === 'month' ? new Date(Date.UTC(year, month - 1 + amount, 1)) : new Date(Date.UTC(year + amount, month - 1, 1))
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate()
  target.setUTCDate(Math.min(day, lastDay))
  return target.toISOString().slice(0, 10)
}

function priorVisitPeriod(range: DataTableDateRange): { from: string; to: string; label: string } | null {
  if (!range) return null
  if (range.preset === 'today') {
    const previous = shiftIsoDate(range.from, -1, 'day')
    return { from: previous, to: previous, label: 'vs kemarin' }
  }
  if (range.preset === 'week') return { from: shiftIsoDate(range.from, -7, 'day'), to: shiftIsoDate(range.to, -7, 'day'), label: 'vs minggu lalu' }
  if (range.preset === 'month') return { from: shiftIsoDate(range.from, -1, 'month'), to: shiftIsoDate(range.to, -1, 'month'), label: 'vs bulan lalu' }
  if (range.preset === '30days') {
    const length = Math.round((Date.parse(`${range.to}T00:00:00Z`) - Date.parse(`${range.from}T00:00:00Z`)) / 86400000) + 1
    const to = shiftIsoDate(range.from, -1, 'day')
    return { from: shiftIsoDate(to, -(length - 1), 'day'), to, label: 'vs 30 hari sebelumnya' }
  }
  if (range.preset === 'year') return { from: shiftIsoDate(range.from, -1, 'year'), to: shiftIsoDate(range.to, -1, 'year'), label: 'vs tahun lalu' }
  const length = Math.round((Date.parse(`${range.to}T00:00:00Z`) - Date.parse(`${range.from}T00:00:00Z`)) / 86400000) + 1
  const to = shiftIsoDate(range.from, -1, 'day')
  return { from: shiftIsoDate(to, -(length - 1), 'day'), to, label: 'vs periode sebelumnya' }
}

function inferVisitDatePreset(from: string, to: string): DataTableDateRange {
  if (!from || !to) return null
  const now = todayJakarta()
  const toDate = new Date(`${to}T00:00:00`)
  const startOfWeek = new Date(`${now}T00:00:00`)
  startOfWeek.setDate(startOfWeek.getDate() - ((startOfWeek.getDay() + 6) % 7))
  const weekStart = `${startOfWeek.getFullYear()}-${String(startOfWeek.getMonth() + 1).padStart(2, '0')}-${String(startOfWeek.getDate()).padStart(2, '0')}`
  const thirtyDaysStart = new Date(`${now}T00:00:00`)
  thirtyDaysStart.setDate(thirtyDaysStart.getDate() - 29)
  const thirtyDays = `${thirtyDaysStart.getFullYear()}-${String(thirtyDaysStart.getMonth() + 1).padStart(2, '0')}-${String(thirtyDaysStart.getDate()).padStart(2, '0')}`
  const preset = from === now && to === now ? 'today'
    : from === weekStart && to === now ? 'week'
      : from === `${now.slice(0, 7)}-01` && toDate.getFullYear() === Number(now.slice(0, 4)) && toDate.getMonth() + 1 === Number(now.slice(5, 7)) ? 'month'
        : from === thirtyDays && to === now ? '30days'
          : from === `${now.slice(0, 4)}-01-01` && to === now ? 'year' : 'custom'
  return { preset, from, to }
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

function actionLabel(value: string) {
  return actionCodes.find((item) => item.value === value)?.label || value
}

function actionName(value: string) {
  return actionLabel(value).split(' · ').slice(1).join(' · ') || value
}

type VisitRequestState = 'loading' | 'ready' | 'not-found' | 'error' | 'forbidden' | 'unauthorized' | 'unavailable'

function mapVisitRequestError(error: unknown): { state: VisitRequestState; message: string } {
  if (error instanceof PhVisitApiError) {
    if (error.status === 401) return { state: 'unauthorized', message: error.message }
    if (error.status === 403) return { state: 'forbidden', message: error.message }
    if (error.status === 404) return { state: 'not-found', message: error.message }
    return { state: 'error', message: error.message }
  }
  return { state: 'error', message: 'Kunjungan PH gagal dimuat. Coba lagi.' }
}

function usePhVisitHistory(account: string, page = 1, perPage = 25, assignedOnly = false) {
  const basePath = (appContext?.basePath || '').replace(/\/$/, '')
  const [state, setState] = useState<VisitRequestState>('loading')
  const [data, setData] = useState<PhVisitHistoryResponse | null>(null)
  const [errorMessage, setErrorMessage] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    setState('loading')
    setData(null)
    setErrorMessage('')
    loadPhVisitHistory(basePath, account, page, perPage, controller.signal, assignedOnly)
      .then((result) => { setData(result); setState('ready') })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === 'AbortError') return
        const mapped = mapVisitRequestError(error)
        setState(mapped.state)
        setErrorMessage(mapped.message)
      })
    return () => controller.abort()
  }, [account, assignedOnly, basePath, page, perPage])

  return { state, data, errorMessage, basePath }
}

function usePhPromiseHistory(account: string) {
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading')
  const [items, setItems] = useState<PhPromiseItem[]>([])
  const [errorMessage, setErrorMessage] = useState('')
  useEffect(() => {
    if (!account) { setItems([]); setState('ready'); return }
    const controller = new AbortController()
    setState('loading')
    loadPhPromises(controller.signal, account)
      .then((result) => { setItems(result.items); setState('ready') })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === 'AbortError') return
        setErrorMessage(error instanceof Error ? error.message : 'Riwayat janji bayar gagal dimuat.')
        setState('error')
      })
    return () => controller.abort()
  }, [account])
  return { state, items, errorMessage }
}

function usePhVisitDetail(visitId: string, assignedOnly = false) {
  const basePath = (appContext?.basePath || '').replace(/\/$/, '')
  const [state, setState] = useState<VisitRequestState>('loading')
  const [visit, setVisit] = useState<PhVisit | null>(null)
  const [errorMessage, setErrorMessage] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    setState('loading')
    setVisit(null)
    setErrorMessage('')
    loadPhVisit(basePath, visitId, controller.signal, assignedOnly)
      .then((result) => { setVisit(result); setState('ready') })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === 'AbortError') return
        const mapped = mapVisitRequestError(error)
        setState(mapped.state)
        setErrorMessage(mapped.message)
      })
    return () => controller.abort()
  }, [assignedOnly, basePath, visitId])

  return { state, visit, errorMessage, basePath }
}

type DebtorLoadState = 'loading' | 'ready' | 'not-found' | 'error' | 'forbidden' | 'unauthorized' | 'unavailable'

function usePhDebtor(account: string, assignedOnly = false) {
  const basePath = (appContext?.basePath || '').replace(/\/$/, '')
  const [searchParams] = useSearchParams()
  const created = searchParams.get('created') || ''
  const actualDate = searchParams.get('actual_date') || ''
  const rangeStart = searchParams.get('range_start') || ''
  const rangeQueryParams = new URLSearchParams()
  if (created) rangeQueryParams.set('created', created)
  if (actualDate) rangeQueryParams.set('actual_date', actualDate)
  if (rangeStart) rangeQueryParams.set('range_start', rangeStart)
  const rangeQuery = rangeQueryParams.toString()
  const [state, setState] = useState<DebtorLoadState>('loading')
  const [debtor, setDebtor] = useState<PhDebtor | null>(null)
  const [errorMessage, setErrorMessage] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    const options = {
      created: created || undefined,
      actualDate: actualDate || undefined,
      rangeStart: rangeStart || undefined,
      assignedOnly,
      accessScopeKey: JSON.stringify([
        appContext?.user?.employeeId || '',
        appContext?.user?.officeCode || '',
        appContext?.user?.role || '',
        appContext?.user?.permissions || [],
      ]),
    }
    setState('loading')
    setDebtor(null)
    setErrorMessage('')
    loadPhDebtor(account, basePath, controller.signal, { ...options, fast: true })
      .then((result) => {
        if (controller.signal.aborted) return
        setDebtor(result)
        setState(result ? 'ready' : 'not-found')
        if (!result?.balance_pending) return

        void loadPhDebtor(account, basePath, controller.signal, options)
          .then((updated) => {
            if (controller.signal.aborted) return
            setDebtor(updated)
            if (!updated) setState('not-found')
          })
          .catch(() => {
            if (controller.signal.aborted) return
            setDebtor((current) => current ? { ...current, balance_pending: false } : current)
          })
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === 'AbortError') return
        if (error instanceof PhApiError) {
          setErrorMessage(error.message)
          setState(error.status === 401 ? 'unauthorized' : error.status === 403 ? 'forbidden' : error.status === 404 ? 'unavailable' : 'error')
          return
        }
        setErrorMessage('Data rekening PH gagal dimuat. Coba lagi.')
        setState('error')
      })
    return () => controller.abort()
  }, [account, actualDate, assignedOnly, basePath, created, rangeStart])

  return { state, debtor, errorMessage, basePath, rangeQuery }
}

function AccountRequestState({ state, message, basePath, assignedOnly = false }: { state: Exclude<DebtorLoadState, 'loading' | 'ready' | 'not-found'>; message: string; basePath: string; assignedOnly?: boolean }) {
  const forbidden = state === 'forbidden'
  const unauthorized = state === 'unauthorized'
  const unavailable = state === 'unavailable'
  const Icon = forbidden || unauthorized ? ShieldX : ShieldAlert
  const title = forbidden ? 'Akses rekening PH ditolak' : unauthorized ? 'Sesi login berakhir' : unavailable ? 'Data PH lokal tidak aktif' : 'Detail rekening gagal dimuat'
  return <Card className="ph-request-card"><CardContent className="ph-request-state" role="alert">
    <Icon size={20} aria-hidden="true" />
    <strong>{title}</strong>
    <p>{message || 'Coba lagi atau kembali ke daftar PH.'}</p>
    {unauthorized && <Button variant="outline" onClick={() => window.location.assign(`${basePath}/login`)}>Login kembali</Button>}
    <Button asChild variant="ghost"><Link to={assignedOnly ? '/hapus-buku/account-handle' : '/hapus-buku'}><ArrowLeft size={15} /> Kembali ke daftar PH</Link></Button>
  </CardContent></Card>
}

function PhVisitMobileAccount({ debtor }: { debtor: PhDebtor }) {
  const address = [debtor.alamat, debtor.desa, debtor.kecamatan, debtor.kabupaten_kota]
    .filter(Boolean)
    .join(', ')

  return <Card className="panel-card ph-visit-mobile-account">
    <CardContent>
      <div className="ph-visit-mobile-account-heading">
        <span>Rekening Hapus Buku</span>
        <strong>{debtor.nama_nasabah || 'Nama tidak tersedia'}</strong>
        <small>{debtor.nomor_rekening} · {debtor.nama_kantor || `Kantor ${debtor.kode_kantor || '—'}`}</small>
      </div>
      <div className="ph-visit-mobile-account-details">
        <div><span>Saldo PH</span><strong>{formatPhCurrency(debtor.saldo_ph)}</strong></div>
        <div><span>Alamat</span><strong>{address || 'Alamat belum tersedia'}</strong></div>
      </div>
    </CardContent>
  </Card>
}

function PhDebtorSummary({ debtor, lastVisit, promiseHistory, account, rangeQuery, assignedOnly }: { debtor: PhDebtor; lastVisit?: PhVisit; promiseHistory: ReturnType<typeof usePhPromiseHistory>; account: string; rangeQuery: string; assignedOnly: boolean }) {
  const promiseLabels: Record<string, string> = {
    PTP: 'PTP · Promise to Pay',
    PET: 'PET · Pick up Promise Taken',
    PPK: 'PPK · Pick up Payment Collected',
    LNS: 'LNS · Pelunasan',
    RES: 'RES · Restruktur',
  }
  const paymentStatus = debtor.balance_pending
    ? 'Memuat data pembayaran…'
    : debtor.payment_status === 'paid'
      ? 'Sudah bayar'
      : debtor.payment_status === 'unpaid'
        ? 'Belum bayar'
        : 'Belum tersedia'
  const visitStatus = debtor.balance_pending
    ? 'Memuat aktivitas…'
    : debtor.last_visit_status === 'contacted'
      ? 'Contacted'
      : debtor.last_visit_status === 'non_contacted'
        ? 'Non-contacted'
        : 'Belum ada kunjungan'
  const lastPromiseAmount = debtor.balance_pending
    ? 'Memuat...'
    : debtor.last_promise_code
      ? formatPhCurrency(debtor.last_promise_amount ?? null)
      : '-'

  return <div className="ph-account-summary-stack">
    <Card className="panel-card ph-account-balance-card">
      <CardContent className="ph-account-balance-content">
        <div className="ph-account-balance-primary">
          <span>Saldo PH saat ini</span>
          <strong>{debtor.balance_pending ? 'Memuat…' : formatPhCurrency(debtor.saldo_ph)}</strong>
          <small>Saldo closing dikurangi Amount Call</small>
        </div>
        <div className="ph-account-balance-breakdown">
          <div><span>Saldo closing</span><strong>{formatPhCurrency(debtor.saldo_hapus_buku)}</strong></div>
          <div><span>Amount Call</span><strong>{debtor.balance_pending ? 'Memuat…' : formatPhCurrency(debtor.amount_call ?? null)}</strong></div>
          <small>Periode {formatPhDate(debtor.created || null)} – {formatPhDate(debtor.actual_date || null)}</small>
        </div>
      </CardContent>
    </Card>

    <div className="ph-account-detail-grid">
      <Card className="panel-card ph-account-section">
        <CardHeader className="panel-heading"><div><CardTitle>Identitas rekening</CardTitle><CardDescription>Data debitur dan lokasi rekening.</CardDescription></div><Wallet size={17} className="panel-icon" /></CardHeader>
        <CardContent className="ph-account-summary-grid">
          <PhField label="Nama debitur" value={debtor.nama_nasabah || 'Nama tidak tersedia'} />
          <PhField label="Nomor rekening" value={debtor.nomor_rekening} />
          <PhField label="Rekening lama" value={debtor.nomor_rekening_lama || '—'} />
          <PhField label="Kantor" value={[debtor.kode_kantor, debtor.nama_kantor].filter(Boolean).join(' · ') || '—'} />
          <PhField label="Alamat lengkap" value={debtor.alamat || '—'} wide />
          <PhField label="Desa" value={debtor.desa || '—'} />
          <PhField label="Kecamatan" value={debtor.kecamatan || '—'} />
          <PhField label="Kabupaten / kota" value={debtor.kabupaten_kota || '—'} />
        </CardContent>
      </Card>

      <div className="ph-account-side-sections">
        <Card className="panel-card ph-account-section">
          <CardHeader className="panel-heading"><div><CardTitle>Pembayaran</CardTitle><CardDescription>Informasi pokok rekening dan pembayaran terakhir.</CardDescription></div></CardHeader>
          <CardContent className="ph-account-summary-grid">
            <PhField label="Plafond" value={formatPhCurrency(debtor.plafond)} />
            <PhField label="Status pembayaran" value={paymentStatus} />
            <PhField
              label="Pembayaran terakhir"
              value={debtor.last_payment
                ? `${formatPhCurrency(debtor.last_payment.amount)} · ${formatPhDate(debtor.last_payment.transaction_date)}`
                : debtor.balance_pending ? 'Memuat data pembayaran…' : 'Belum ada'}
            />
            <PhField label="Amount Collect" value={debtor.balance_pending ? 'Memuat…' : `${formatPhCurrency(debtor.amount_call ?? null)} · Periode ${formatPhDate(debtor.created || null)}–${formatPhDate(debtor.actual_date || null)}`} wide />
            <PhField label="Rekening tabungan" value={debtor.rekening_tabungan?.join(' · ') || '—'} wide />
          </CardContent>
        </Card>

        <Card className="panel-card ph-account-section">
          <CardHeader className="panel-heading"><div><CardTitle>Aktivitas penagihan</CardTitle><CardDescription>Kunjungan dan janji tindak lanjut terbaru.</CardDescription></div></CardHeader>
          <CardContent className="ph-account-summary-grid">
            <PhField label="Kunjungan dalam rentang" value={debtor.balance_pending ? 'Memuat…' : `${countFormatter.format(debtor.visit_frequency || 0)} kali`} />
            <PhField label="Status kunjungan terakhir" value={`${visitStatus}${debtor.last_visit_code ? ` · ${debtor.last_visit_code}` : ''}${debtor.last_visit_at ? ` · ${formatPhDate(debtor.last_visit_at.slice(0, 10))}` : ''}`} />
            {lastVisit && <PhField label="Orang ditemui terakhir" value={[lastVisit.personName, lastVisit.personMet, lastVisit.personPhone].filter(Boolean).join(' · ') || 'Tidak ada'} wide />}
            <PhField label="Janji bayar terakhir" value={debtor.balance_pending ? 'Memuat…' : debtor.last_promise_code ? `${promiseLabels[debtor.last_promise_code] || debtor.last_promise_code} · ${formatPhDate(debtor.last_promise_at?.slice(0, 10) || null)}` : 'Belum ada'} wide />
            <PhField label="Nominal janji bayar terakhir" value={lastPromiseAmount} wide />
            <PhField label="Jumlah janji bayar" value={promiseHistory.state === 'loading' ? 'Memuat…' : `${countFormatter.format(promiseHistory.items[0]?.promise_count ?? 0)} kali`} wide />
          </CardContent>
          <CardContent className="ph-debtor-promise-history">
            <div className="ph-debtor-promise-history-heading"><strong>Riwayat janji bayar</strong><span>{promiseHistory.state === 'loading' ? 'Memuat riwayat…' : promiseHistory.state === 'ready' ? `${countFormatter.format(promiseHistory.items.length)} catatan` : 'Riwayat sementara tidak tersedia'}</span></div>
            {promiseHistory.state === 'loading' && <div className="ph-debtor-promise-empty" role="status">Memuat janji bayar…</div>}
            {promiseHistory.state === 'error' && <div className="ph-debtor-promise-empty" role="alert">{promiseHistory.errorMessage}</div>}
            {promiseHistory.state === 'ready' && promiseHistory.items.length === 0 && <div className="ph-debtor-promise-empty">Belum ada catatan janji bayar untuk rekening ini.</div>}
            {promiseHistory.state === 'ready' && promiseHistory.items.length > 0 && <div className="ph-debtor-promise-list">{promiseHistory.items.map((item) => <Link key={item.visit_id} to={withRangeQuery(`${accountPath(account, assignedOnly)}/kunjungan/${item.visit_id}`, rangeQuery)} className="ph-debtor-promise-row">
              <span className="ph-debtor-promise-date">{formatPhDate(item.recorded_at.slice(0, 10))}</span>
              <span className="ph-debtor-promise-main"><strong>{actionLabel(item.kode_tindakan)}</strong><small>Jatuh tempo {formatPhDate(item.tanggal_janji)} · {item.employee_name || item.employee_id || 'Petugas'}</small>{item.note && <small>{item.note}</small>}</span>
              <strong className="ph-debtor-promise-amount">{formatPhCurrency(item.nominal_janji)}</strong>
              <ArrowRight size={16} className="ph-visit-history-arrow" />
            </Link>)}</div>}
          </CardContent>
        </Card>
      </div>
    </div>
  </div>
}

function PhField({ label, value, emphasis = false, wide = false }: { label: string; value: string; emphasis?: boolean; wide?: boolean }) {
  return <div className={`ph-field${emphasis ? ' ph-field-emphasis' : ''}${wide ? ' ph-field-wide' : ''}`}><span>{label}</span><strong>{value}</strong></div>
}

function PhVisitRequestState({ state, message, basePath, title = 'Kunjungan tidak ditemukan', assignedOnly = false }: { state: Exclude<VisitRequestState, 'loading' | 'ready'>; message: string; basePath: string; title?: string; assignedOnly?: boolean }) {
  const unauthorized = state === 'unauthorized'
  const forbidden = state === 'forbidden'
  const Icon = unauthorized || forbidden ? ShieldX : ShieldAlert
  const heading = unauthorized ? 'Sesi login berakhir' : forbidden ? 'Akses kunjungan PH ditolak' : state === 'not-found' ? title : state === 'unavailable' ? 'Data PH lokal tidak aktif' : 'Kunjungan PH gagal dimuat'
  return <Card className="ph-request-card"><CardContent className="ph-request-state" role="alert">
    <Icon size={20} aria-hidden="true" /><strong>{heading}</strong><p>{message || 'Coba lagi atau kembali ke daftar PH.'}</p>
    {unauthorized && <Button variant="outline" onClick={() => window.location.assign(`${basePath}/login`)}>Login kembali</Button>}
    <Button asChild variant="ghost"><Link to={assignedOnly ? '/hapus-buku/account-handle' : '/hapus-buku'}><ArrowLeft size={15} /> Kembali ke daftar PH</Link></Button>
  </CardContent></Card>
}

function VisitRows({ visits, emptyMessage, rangeQuery = '', assignedOnly = false }: { visits: PhVisit[]; emptyMessage: string; rangeQuery?: string; assignedOnly?: boolean }) {
  if (!visits.length) return <div className="ph-visit-empty"><MapPin size={19} /><strong>Belum ada riwayat kunjungan</strong><p>{emptyMessage}</p></div>
  return <div className="ph-visit-history-list">
    {visits.map((visit) => <Link to={visitPath(visit, rangeQuery, assignedOnly)} className="ph-visit-history-row" key={visit.id}>
      <span className="ph-visit-history-icon"><MapPinned size={16} /></span>
      <span className="ph-visit-history-main">
        <strong>{actionLabel(visit.actionCode)}</strong>
        <span>{visit.note}</span>
        <small>{visit.author} · {formatDateTime(visit.createdAt)}</small>
        <span className="ph-visit-history-contact">
          <span className="ph-visit-history-contact-field"><small>Orang ditemui</small><strong>{visit.personName || visit.personMet}</strong>{visit.personName && <small>Hubungan: {visit.personMet}</small>}</span>
          <span className="ph-visit-history-contact-field"><small>Tempat ditemui</small><strong>{visit.location === 'Rumah' ? 'Rumah debitur' : visit.location === 'Kantor' ? 'Kantor bank' : visit.location || 'Tidak dicatat'}</strong></span>
          {visit.personPhone && <span className="ph-visit-history-contact-field"><small>Nomor telepon</small><strong>{visit.personPhone}</strong></span>}
        </span>
      </span>
      <ArrowRight size={16} className="ph-visit-history-arrow" />
    </Link>)}
  </div>
}

function VisitPagination({ page, totalPages, onPageChange }: { page: number; totalPages: number; onPageChange: (page: number) => void }) {
  if (totalPages <= 1) return null
  return <div className="ph-visit-pagination" aria-label="Pagination riwayat kunjungan">
    <span>Halaman {page} dari {totalPages}</span>
    <div><Button variant="outline" size="sm" onClick={() => onPageChange(page - 1)} disabled={page <= 1}><ChevronLeft size={15} /> Sebelumnya</Button><Button variant="outline" size="sm" onClick={() => onPageChange(page + 1)} disabled={page >= totalPages}>Berikutnya <ChevronRight size={15} /></Button></div>
  </div>
}

export function CollectionPhDebtorDetailPage({ assignedOnly = false }: { assignedOnly?: boolean } = {}) {
  const { account = '' } = useParams()
  const { state, debtor, errorMessage, basePath, rangeQuery } = usePhDebtor(account, assignedOnly)
  const historyQuery = usePhVisitHistory(account, 1, 25, assignedOnly)
  const promiseHistory = usePhPromiseHistory(account)

  if (state === 'loading') return <PhPageLoading />
  if (state === 'not-found') return <PhNotFound assignedOnly={assignedOnly} />
  if (state !== 'ready') return <AccountRequestState state={state} message={errorMessage} basePath={basePath} assignedOnly={assignedOnly} />
  if (!debtor) return <PhNotFound assignedOnly={assignedOnly} />
  const history = historyQuery.state === 'ready' ? historyQuery.data?.items || [] : []
  const historyCount = historyQuery.state === 'ready' ? historyQuery.data?.pagination.total_rows || 0 : 0
  const visitBlockedReason = debtor.balance_pending
    ? 'Memuat saldo PH terbaru. Tombol kunjungan akan aktif setelah saldo terverifikasi.'
    : phVisitBlockedReason(debtor.saldo_ph)

  return <div className="page-stack ph-account-detail-page">
    <div className="ph-debtor-heading">
      <div><h1>{debtor.nama_nasabah || 'Nama tidak tersedia'}</h1><p>{debtor.nomor_rekening} · Kantor {debtor.kode_kantor || '—'}</p></div>
      {visitBlockedReason
        ? <Button type="button" size="sm" className="primary-action" disabled title={visitBlockedReason}>{debtor.balance_pending ? 'Memuat saldo…' : isPhBalanceSettled(debtor.saldo_ph) ? 'Saldo lunas' : 'Saldo belum tersedia'}</Button>
        : <Button asChild size="sm" className="primary-action"><Link to={withRangeQuery(`${accountPath(account, assignedOnly)}/kunjungan/new`, rangeQuery)}><Plus size={14} /> Catat kunjungan</Link></Button>}
    </div>
    {visitBlockedReason && <div className="ph-amount-call-notice" role="status">{visitBlockedReason}</div>}
    <PhDebtorSummary debtor={debtor} lastVisit={history[0]} promiseHistory={promiseHistory} account={account} rangeQuery={rangeQuery} assignedOnly={assignedOnly} />
    <Card className="panel-card ph-visit-history-card">
      <CardHeader className="panel-heading"><div><CardTitle>Riwayat kunjungan</CardTitle><CardDescription>{historyQuery.state === 'loading' ? 'Memuat riwayat kunjungan…' : historyQuery.state === 'ready' ? historyCount ? `${countFormatter.format(historyCount)} catatan tersimpan untuk rekening ini.` : 'Belum ada catatan kunjungan pada rekening ini.' : 'Riwayat kunjungan sementara tidak tersedia.'}</CardDescription></div></CardHeader>
      <CardContent>
        {historyQuery.state === 'ready'
          ? <><VisitRows visits={history.slice(0, 5)} emptyMessage="Mulai dengan mencatat kunjungan pertama untuk rekening ini." rangeQuery={rangeQuery} assignedOnly={assignedOnly} /><div className="ph-account-history-actions"><Button asChild variant="outline" size="sm"><Link to={withRangeQuery(`${accountPath(account, assignedOnly)}/riwayat`, rangeQuery)}>Lihat semua riwayat <ArrowRight size={14} /></Link></Button></div></>
          : historyQuery.state === 'loading'
            ? <div className="ph-visit-empty" role="status">Memuat riwayat kunjungan…</div>
            : <PhVisitRequestState state={historyQuery.state} message={historyQuery.errorMessage} basePath={basePath} assignedOnly={assignedOnly} />}
      </CardContent>
    </Card>
  </div>
}

export function CollectionPhVisitHistoryPage({ assignedOnly = false }: { assignedOnly?: boolean } = {}) {
  const { account = '' } = useParams()
  const { state, debtor, errorMessage, basePath, rangeQuery } = usePhDebtor(account, assignedOnly)
  const [page, setPage] = useState(1)
  const historyQuery = usePhVisitHistory(account, page, 25, assignedOnly)

  if (state === 'loading' || historyQuery.state === 'loading') return <PhPageLoading />
  if (state === 'not-found') return <PhNotFound assignedOnly={assignedOnly} />
  if (state !== 'ready') return <AccountRequestState state={state} message={errorMessage} basePath={basePath} assignedOnly={assignedOnly} />
  if (historyQuery.state !== 'ready') return <PhVisitRequestState state={historyQuery.state} message={historyQuery.errorMessage} basePath={basePath} assignedOnly={assignedOnly} />
  if (!debtor) return <PhNotFound assignedOnly={assignedOnly} />
  const history = historyQuery.data?.items || []
  const pagination = historyQuery.data?.pagination

  return <div className="page-stack">
    <PageHeader className="history-intro ph-detail-intro" eyebrow={<div className="overline">Riwayat kunjungan PH</div>} title={debtor.nama_nasabah || 'Nama tidak tersedia'} description={<>{debtor.nomor_rekening} <i>·</i> Kantor {debtor.kode_kantor || '—'}</>} actions={<Button asChild variant="outline"><Link to={withRangeQuery(accountPath(account, assignedOnly), rangeQuery)}><ArrowLeft size={15} /> Detail rekening</Link></Button>} />
    <Card className="panel-card ph-visit-history-card">
      <CardHeader className="panel-heading"><div><CardTitle>Riwayat kunjungan</CardTitle><CardDescription>Catatan terbaru seluruh petugas pada rekening ini, sesuai cakupan akses akun.</CardDescription></div><Badge variant="outline">{countFormatter.format(pagination?.total_rows || 0)} catatan</Badge></CardHeader>
      <CardContent><VisitRows visits={history} emptyMessage="Belum ada kunjungan yang tercatat pada rekening ini." rangeQuery={rangeQuery} assignedOnly={assignedOnly} /><VisitPagination page={pagination?.page || 1} totalPages={pagination?.total_pages || 1} onPageChange={setPage} /></CardContent>
    </Card>
  </div>
}

export function CollectionPhVisitDetailPage({ assignedOnly = false }: { assignedOnly?: boolean } = {}) {
  const { account = '', visitId = '' } = useParams()
  const [detailParams] = useSearchParams()
  const requestedReturnTo = detailParams.get('return_to') || ''
  const recapReturnTo = requestedReturnTo.startsWith('/hapus-buku/kunjungan?') ? requestedReturnTo : ''
  const { state, debtor, errorMessage, basePath, rangeQuery } = usePhDebtor(account, assignedOnly)
  const visitQuery = usePhVisitDetail(visitId, assignedOnly)
  const [photoZoomOpen, setPhotoZoomOpen] = useState(false)
  const [photoZoom, setPhotoZoom] = useState(1)
  const [photoPan, setPhotoPan] = useState({ x: 0, y: 0 })
  const [photoPanning, setPhotoPanning] = useState(false)
  const photoViewerRef = useRef<HTMLDivElement>(null)
  const photoPanDragRef = useRef<{ pointerId: number; startX: number; startY: number; originX: number; originY: number } | null>(null)

  function setPhotoZoomLevel(nextZoom: number) {
    setPhotoZoom(nextZoom)
    setPhotoPan({ x: 0, y: 0 })
  }

  function startPhotoPan(event: ReactPointerEvent<HTMLImageElement>) {
    if (photoZoom <= 1) return
    event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
    photoPanDragRef.current = { pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, originX: photoPan.x, originY: photoPan.y }
    setPhotoPanning(true)
  }

  function movePhotoPan(event: ReactPointerEvent<HTMLImageElement>) {
    const drag = photoPanDragRef.current
    const viewer = photoViewerRef.current
    if (!drag || drag.pointerId !== event.pointerId || !viewer) return
    const imageWidth = event.currentTarget.offsetWidth * photoZoom
    const imageHeight = event.currentTarget.offsetHeight * photoZoom
    const maxX = Math.max(0, (imageWidth - viewer.clientWidth) / 2)
    const maxY = Math.max(0, (imageHeight - viewer.clientHeight) / 2)
    const x = Math.min(maxX, Math.max(-maxX, drag.originX + event.clientX - drag.startX))
    const y = Math.min(maxY, Math.max(-maxY, drag.originY + event.clientY - drag.startY))
    setPhotoPan({ x, y })
  }

  function stopPhotoPan(event: ReactPointerEvent<HTMLImageElement>) {
    if (photoPanDragRef.current?.pointerId !== event.pointerId) return
    photoPanDragRef.current = null
    setPhotoPanning(false)
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId)
  }

  if (state === 'loading' || visitQuery.state === 'loading') return <PhPageLoading />
  if (state === 'not-found') return <PhNotFound assignedOnly={assignedOnly} />
  if (state !== 'ready') return <AccountRequestState state={state} message={errorMessage} basePath={basePath} assignedOnly={assignedOnly} />
  if (visitQuery.state !== 'ready') return <PhVisitRequestState state={visitQuery.state} message={visitQuery.errorMessage} basePath={basePath} assignedOnly={assignedOnly} />
  if (!debtor) return <PhNotFound assignedOnly={assignedOnly} />
  const visit = visitQuery.visit
  if (!visit) return <PhVisitNotFound account={account} assignedOnly={assignedOnly} />
  if (visit.account !== account || visit.phAccountId !== debtor.id) return <PhVisitNotFound account={account} assignedOnly={assignedOnly} />

  const hasCoordinates = typeof visit.latitude === 'number' && typeof visit.longitude === 'number'
  return <div className="page-stack">
    <PageHeader className="history-intro ph-detail-intro" title={actionLabel(visit.actionCode)} description={<>{debtor.nama_nasabah || 'Nama tidak tersedia'} <i>·</i> {debtor.nomor_rekening}</>} actions={<Button asChild variant="outline"><Link to={recapReturnTo || withRangeQuery(`${accountPath(account, assignedOnly)}/riwayat`, rangeQuery)}><ArrowLeft size={15} /> {recapReturnTo ? 'Kembali ke rekap' : 'Riwayat kunjungan'}</Link></Button>} />
    <div className="ph-visit-detail-meta"><span><CalendarClock size={15} /> {formatDateTime(visit.createdAt)}</span><Badge variant="outline">Hapus Buku</Badge><span>{visit.actionCode}</span></div>
    <div className="ph-visit-detail-grid">
      <Card className="panel-card"><CardHeader className="panel-heading"><div><CardTitle>Hasil kunjungan</CardTitle><CardDescription>Ringkasan tindakan dan tindak lanjut.</CardDescription></div></CardHeader>
        <CardContent className="ph-visit-fields">
          <PhField label="Kode tindakan" value={actionLabel(visit.actionCode)} />
          <PhField label="Jenis tindakan" value={visit.actionType} />
          <PhField label="Lokasi tindakan" value={visit.location} />
          <PhField label="Hubungan orang ditemui" value={visit.personMet} />
          {visit.personName && <PhField label="Nama orang ditemui" value={visit.personName} />}
          {visit.personPhone && <PhField label="Telepon orang ditemui" value={visit.personPhone} />}
          {visit.promiseAmount !== null && <PhField label="Nominal janji bayar" value={formatPhCurrency(visit.promiseAmount)} />}
          {visit.promiseDate && <PhField label="Tanggal janji bayar" value={formatPhDate(visit.promiseDate)} />}
          <div className="ph-visit-note"><span>Keterangan</span><p>{visit.note}</p></div>
          <div className="ph-visit-author"><span className="visit-author-avatar">{visit.author.slice(0, 1).toUpperCase()}</span><span>Dicatat oleh <strong>{visit.author}</strong></span></div>
        </CardContent>
      </Card>
      <div className="ph-visit-detail-aside">
        <Card className="panel-card"><CardHeader className="panel-heading"><div><CardTitle>Lokasi dan foto</CardTitle><CardDescription>Lokasi dan lampiran hasil kunjungan.</CardDescription></div><MapPin size={17} className="panel-icon" /></CardHeader><CardContent>
          {hasCoordinates ? <div className="ph-visit-coordinate"><MapPinned size={15} /><span>{visit.latitude}, {visit.longitude}</span></div> : <div className="ph-visit-placeholder"><Navigation size={16} /><span>Koordinat tidak dicatat.</span></div>}
          {visit.hasPhoto ? <button type="button" className="ph-visit-photo-trigger" aria-label="Buka foto kunjungan dalam ukuran besar" onClick={() => { setPhotoZoom(1); setPhotoZoomOpen(true) }}><img className="ph-visit-photo-image" src={phVisitPhotoUrl(basePath, visit.id, assignedOnly)} alt={`Foto kunjungan ${visit.account}`} loading="lazy" /><span className="ph-visit-photo-zoom-hint">Klik foto untuk memperbesar</span></button> : <div className="ph-visit-placeholder"><Camera size={16} /><span>Foto tidak dilampirkan.</span></div>}
        </CardContent></Card>
        {visit.hasPhoto && <Dialog open={photoZoomOpen} onOpenChange={(open) => { setPhotoZoomOpen(open); if (!open) { setPhotoZoomLevel(1); photoPanDragRef.current = null; setPhotoPanning(false) } }}>
          <DialogContent className="ph-visit-photo-dialog">
            <DialogHeader className="ph-visit-photo-dialog-header">
              <DialogTitle>Foto kunjungan</DialogTitle>
              <DialogDescription>{visit.account} · {formatDateTime(visit.createdAt)} · Seret foto saat diperbesar untuk melihat detail lain.</DialogDescription>
            </DialogHeader>
            <div ref={photoViewerRef} className="ph-visit-photo-viewer" aria-label="Pratinjau foto yang bisa diperbesar dan digeser">
              <img className={`ph-visit-photo-zoom-image${photoZoom > 1 ? ' is-zoomed' : ''}${photoPanning ? ' is-panning' : ''}`} src={phVisitPhotoUrl(basePath, visit.id, assignedOnly)} alt={`Foto kunjungan ${visit.account}`} draggable={false} onPointerDown={startPhotoPan} onPointerMove={movePhotoPan} onPointerUp={stopPhotoPan} onPointerCancel={stopPhotoPan} style={{ transform: `translate3d(${photoPan.x}px, ${photoPan.y}px, 0) scale(${photoZoom})`, touchAction: photoZoom > 1 ? 'none' : 'auto' }} />
            </div>
            <DialogFooter className="ph-visit-photo-zoom-controls">
              <Button type="button" variant="outline" size="icon-sm" aria-label="Perkecil foto" title="Perkecil" disabled={photoZoom <= 0.5} onClick={() => setPhotoZoomLevel(Math.max(0.5, Number((photoZoom - 0.25).toFixed(2))))}><Minus size={16} /></Button>
              <Button type="button" variant="outline" size="sm" aria-label="Atur ulang pembesaran foto" title="Atur ulang" onClick={() => setPhotoZoomLevel(1)}>{Math.round(photoZoom * 100)}%</Button>
              <Button type="button" variant="outline" size="icon-sm" aria-label="Perbesar foto" title="Perbesar" disabled={photoZoom >= 5} onClick={() => setPhotoZoomLevel(Math.min(5, Number((photoZoom + 0.25).toFixed(2))))}><Plus size={16} /></Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>}
        <Card className="panel-card ph-visit-debtor-card"><CardContent><div><span>Rekening terkait</span><strong>{debtor.nama_nasabah || 'Nama tidak tersedia'}</strong><small>{debtor.nomor_rekening} · Kantor {debtor.kode_kantor || '—'}</small></div><Button asChild variant="ghost" size="icon-sm" aria-label="Buka detail rekening"><Link to={withRangeQuery(accountPath(account, assignedOnly), rangeQuery)}><ArrowRight size={15} /></Link></Button></CardContent></Card>
      </div>
    </div>
  </div>
}

export function CollectionPhVisitCreatePage({ assignedOnly = false }: { assignedOnly?: boolean } = {}) {
  const { account = '' } = useParams()
  const { state, debtor, errorMessage, basePath, rangeQuery } = usePhDebtor(account, assignedOnly)
  const promiseHistory = usePhPromiseHistory(account)
  const navigate = useNavigate()
  const [visitTab, setVisitTab] = useState('form')
  const [actionCatalog, setActionCatalog] = useState<PhVisitAction[]>([])
  const [peopleMet, setPeopleMet] = useState<PhVisitPersonOption[]>([])
  const [savedContacts, setSavedContacts] = useState<SavedPhVisitContact[]>([])
  const [contactChoice, setContactChoice] = useState('new')
  const [peopleMetUsingFallback, setPeopleMetUsingFallback] = useState(false)
  const [actionCatalogLoading, setActionCatalogLoading] = useState(true)
  const [actionCatalogError, setActionCatalogError] = useState('')
  const [peopleMetError, setPeopleMetError] = useState('')
  const [actionCode, setActionCode] = useState('')
  const [actionType, setActionType] = useState('Kunjungan')
  const [location, setLocation] = useState('')
  const [person, setPerson] = useState('')
  const [personName, setPersonName] = useState('')
  const [personPhone, setPersonPhone] = useState('')
  const [note, setNote] = useState('')
  const [promiseAmount, setPromiseAmount] = useState('')
  const [promiseDate, setPromiseDate] = useState('')
  const [coordinates, setCoordinates] = useState<{ latitude: number; longitude: number }>()
  const [photoName, setPhotoName] = useState('')
  const [photoSize, setPhotoSize] = useState(0)
  const [photoData, setPhotoData] = useState('')
  const [photoMimeType, setPhotoMimeType] = useState('')
  const [photoError, setPhotoError] = useState('')
  const [photoProcessing, setPhotoProcessing] = useState(false)
  const [cameraOpen, setCameraOpen] = useState(false)
  const [cameraError, setCameraError] = useState('')
  const [cameraStream, setCameraStream] = useState<MediaStream | null>(null)
  const [cameraFacingMode, setCameraFacingMode] = useState<'environment' | 'user'>('environment')
  const [cameraSwitching, setCameraSwitching] = useState(false)
  const [locating, setLocating] = useState(false)
  const [locationError, setLocationError] = useState('')
  const [locationPermissionDenied, setLocationPermissionDenied] = useState(false)
  const [saving, setSaving] = useState(false)
  const photoInputRef = useRef<HTMLInputElement>(null)
  const videoRef = useRef<HTMLVideoElement>(null)
  const cameraOpenRef = useRef(false)
  const cameraSessionRef = useRef(0)

  useEffect(() => {
    const controller = new AbortController()
    if (!debtor?.id) return () => controller.abort()
    setActionCatalogLoading(true)
    setActionCatalogError('')
    setPeopleMetError('')
    loadPhVisitActionCatalog(basePath, controller.signal, assignedOnly, debtor.id)
      .then((catalog) => {
        const actions = Array.isArray(catalog?.items)
          ? catalog.items.filter((item) => item && typeof item.kode_tindakan === 'string' && typeof item.nama_tindakan === 'string')
          : []
        const hasPeopleMetCatalog = Array.isArray(catalog?.people_met)
        const apiPeople = hasPeopleMetCatalog
          ? catalog.people_met.filter((item) => item && typeof item.value === 'string' && typeof item.label === 'string')
          : []
        const usingFallback = apiPeople.length === 0
        const people = usingFallback ? fallbackPeopleMetOptions : apiPeople
        setActionCatalog(actions)
        setPeopleMet(people)
        setSavedContacts((catalog?.saved_people || []).map((contact, index) => ({
          key: `contact-${index}`,
          relation: contact.relation,
          name: contact.name,
          phone: contact.phone,
        })))
        setPeopleMetUsingFallback(usingFallback || catalog?.person_catalog_source === 'fallback')
        setActionCatalogError(actions.length ? '' : 'Katalog database belum memiliki tindakan aktif.')
        const diagnostic = catalog?.person_catalog_diagnostic
        const diagnosticText = diagnostic
          ? ` API membaca database ${diagnostic.database}: ${diagnostic.eligible_count} pilihan tersedia (${diagnostic.active_count} aktif dari ${diagnostic.total_count} baris).`
          : ''
        setPeopleMetError('')
        if (usingFallback && diagnostic) {
          console.info(`Katalog orang ditemui memakai fallback sementara.${diagnosticText}`)
        }
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === 'AbortError') return
        const message = error instanceof Error ? error.message : 'Katalog tindakan gagal dimuat.'
        setActionCatalogError(message)
        setPeopleMetError(message)
      })
      .finally(() => {
        if (!controller.signal.aborted) setActionCatalogLoading(false)
      })
    return () => controller.abort()
  }, [assignedOnly, basePath, debtor?.id])

  useEffect(() => {
    if (videoRef.current && cameraStream) videoRef.current.srcObject = cameraStream
  }, [cameraStream, cameraOpen])

  useEffect(() => () => {
    cameraStream?.getTracks().forEach((track) => track.stop())
  }, [cameraStream])

  useEffect(() => () => { cameraOpenRef.current = false; cameraSessionRef.current += 1 }, [])

  useEffect(() => {
    if (actionCode === 'RKS') {
      setPerson('Tidak Ada')
      setPersonName('')
      setPersonPhone('')
      setContactChoice('new')
    }
    else if (person === 'Tidak Ada') { setPerson(''); setPersonName('') }
    if (!promiseCodes.has(actionCode)) {
      setPromiseAmount('')
      setPromiseDate('')
    }
  }, [actionCode])

  useEffect(() => {
    const desktopQuery = window.matchMedia('(min-width: 768px)')
    const resetToFormOnDesktop = (event: MediaQueryListEvent) => {
      if (event.matches) setVisitTab('form')
    }
    desktopQuery.addEventListener('change', resetToFormOnDesktop)
    return () => desktopQuery.removeEventListener('change', resetToFormOnDesktop)
  }, [])

  if (state === 'loading') return <PhPageLoading />
  if (state === 'not-found') return <PhNotFound assignedOnly={assignedOnly} />
  if (state !== 'ready') return <AccountRequestState state={state} message={errorMessage} basePath={basePath} assignedOnly={assignedOnly} />
  if (!debtor) return <PhNotFound assignedOnly={assignedOnly} />

  const activeDebtor = debtor
  const needsPromise = promiseCodes.has(actionCode)
  const promiseAmountDigits = parseIntegerAmountInput(promiseAmount)
  const promiseAmountValue = promiseAmountDigits ? BigInt(promiseAmountDigits) : null
  const balanceValue = activeDebtor.saldo_ph === null ? Number.NaN : Number(activeDebtor.saldo_ph)
  const maxPromiseAmount = Number.isFinite(balanceValue)
    ? BigInt(Math.max(0, Math.floor(balanceValue)))
    : null
  const maxPromiseAmountLabel = maxPromiseAmount === null
    ? '—'
    : formatPhCurrency(maxPromiseAmount.toString())
  const promiseAmountExceedsBalance = needsPromise
    && promiseAmountValue !== null
    && maxPromiseAmount !== null
    && promiseAmountValue > maxPromiseAmount
  const visitBlockedReason = phVisitBlockedReason(activeDebtor.saldo_ph)

  if (visitBlockedReason && !activeDebtor.balance_pending) {
    return <div className="page-stack ph-visit-create-page">
      <PageHeader
        className="history-intro ph-detail-intro"
        eyebrow={<div className="overline">Kunjungan PH</div>}
        title="Kunjungan tidak tersedia"
        description={visitBlockedReason}
        actions={<Button asChild variant="outline"><Link to={withRangeQuery(accountPath(account, assignedOnly), rangeQuery)}>Kembali ke rekening</Link></Button>}
      />
      <PhDebtorSummary debtor={activeDebtor} promiseHistory={promiseHistory} account={account} rangeQuery={rangeQuery} assignedOnly={assignedOnly} />
    </div>
  }

  function locateDevice() {
    setLocationError('')
    setLocationPermissionDenied(false)
    setCoordinates(undefined)
    if (!navigator.geolocation) {
      setLocationError('Browser ini tidak menyediakan akses lokasi. Buka halaman ini di browser yang mendukung lokasi perangkat.')
      return
    }
    setLocating(true)
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setCoordinates({ latitude: Number(position.coords.latitude.toFixed(6)), longitude: Number(position.coords.longitude.toFixed(6)) })
        setLocating(false)
      },
      (error) => {
        setLocating(false)
        if (error.code === error.PERMISSION_DENIED) {
          setLocationPermissionDenied(true)
          setLocationError('Izin lokasi ditolak. Klik “Minta izin lagi”. Jika dialog izin tidak muncul, ubah izin Lokasi untuk situs ini menjadi Izinkan dari ikon di sebelah alamat browser.')
        } else if (error.code === error.TIMEOUT) {
          setLocationError('Pengambilan lokasi melewati batas waktu. Coba lagi setelah GPS aktif dan perangkat mendapat sinyal.')
        } else {
          setLocationError('Lokasi perangkat tidak dapat dibaca. Pastikan layanan lokasi perangkat aktif, lalu coba lagi.')
        }
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 },
    )
  }

  async function handlePhotoChange(file?: File) {
    setPhotoError('')
    if (!file) {
      setPhotoName('')
      setPhotoSize(0)
      setPhotoData('')
      setPhotoMimeType('')
      setPhotoProcessing(false)
      if (photoInputRef.current) photoInputRef.current.value = ''
      return
    }
    if (!isSupportedVisitPhoto(file)) {
      setPhotoError('Pilih foto JPG, PNG, WebP, HEIC, atau HEIF.')
      setPhotoName('')
      setPhotoSize(0)
      setPhotoData('')
      setPhotoMimeType('')
      if (photoInputRef.current) photoInputRef.current.value = ''
      return
    }
    if (file.size > maxVisitSourcePhotoBytes) {
      setPhotoError('Ukuran foto asli maksimal 10 MB.')
      setPhotoName('')
      setPhotoSize(0)
      setPhotoData('')
      setPhotoMimeType('')
      if (photoInputRef.current) photoInputRef.current.value = ''
      return
    }
    setPhotoName('')
    setPhotoSize(0)
    setPhotoData('')
    setPhotoMimeType('')
    setPhotoProcessing(true)
    try {
      const compressed = await compressPhoto(file)
      const outputName = file.name.replace(/\.[^.]+$/, '') || `kunjungan-${Date.now()}`
      setPhotoName(`${outputName}.${compressed.mimeType.split('/')[1]}`)
      setPhotoSize(compressed.blob.size)
      setPhotoData(compressed.dataUrl)
      setPhotoMimeType(compressed.mimeType)
    } catch (error) {
      setPhotoName('')
      setPhotoSize(0)
      setPhotoData('')
      setPhotoMimeType('')
      setPhotoError(error instanceof Error ? error.message : 'Foto tidak dapat diproses.')
    } finally {
      setPhotoProcessing(false)
      if (photoInputRef.current) photoInputRef.current.value = ''
    }
  }

  async function openCamera() {
    setCameraError('')
    setCameraSwitching(false)
    const cameraSession = ++cameraSessionRef.current
    cameraOpenRef.current = true
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      setCameraOpen(true)
      setCameraError('Izin kamera hanya dapat diminta lewat koneksi HTTPS atau localhost. Gunakan HTTPS, lalu coba lagi.')
      return
    }
    setCameraOpen(true)
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      })
      if (!cameraOpenRef.current || cameraSession !== cameraSessionRef.current) {
        stream.getTracks().forEach((track) => track.stop())
        return
      }
      setCameraFacingMode(stream.getVideoTracks()[0]?.getSettings().facingMode === 'user' ? 'user' : 'environment')
      setCameraStream(stream)
    } catch (error) {
      if (!cameraOpenRef.current || cameraSession !== cameraSessionRef.current) return
      const errorName = error instanceof DOMException ? error.name : ''
      setCameraError(errorName === 'NotAllowedError' || errorName === 'PermissionDeniedError'
        ? 'Izin kamera ditolak. Klik “Minta izin lagi”. Jika dialog izin tidak muncul, ubah izin Kamera untuk situs ini menjadi Izinkan dari ikon di sebelah alamat browser.'
        : 'Kamera tidak dapat dibuka. Pastikan kamera perangkat tersedia dan tidak sedang dipakai aplikasi lain, lalu coba lagi.')
    }
  }

  function closeCamera() {
    cameraOpenRef.current = false
    cameraSessionRef.current += 1
    setCameraSwitching(false)
    cameraStream?.getTracks().forEach((track) => track.stop())
    setCameraStream(null)
    setCameraOpen(false)
  }

  async function switchCamera() {
    if (!cameraStream || cameraSwitching || !navigator.mediaDevices?.getUserMedia) return
    const cameraSession = cameraSessionRef.current
    const previousMode = cameraFacingMode
    const nextMode = previousMode === 'environment' ? 'user' : 'environment'
    setCameraSwitching(true)
    setCameraError('')
    cameraStream.getTracks().forEach((track) => track.stop())
    setCameraStream(null)
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { exact: nextMode } }, audio: false })
      if (!cameraOpenRef.current || cameraSession !== cameraSessionRef.current) {
        stream.getTracks().forEach((track) => track.stop())
        return
      }
      setCameraFacingMode(nextMode)
      setCameraStream(stream)
    } catch {
      if (!cameraOpenRef.current || cameraSession !== cameraSessionRef.current) return
      setCameraError(`Kamera ${nextMode === 'user' ? 'depan' : 'belakang'} tidak tersedia. Kamera sebelumnya dipulihkan.`)
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: previousMode } }, audio: false })
        if (!cameraOpenRef.current || cameraSession !== cameraSessionRef.current) {
          stream.getTracks().forEach((track) => track.stop())
          return
        }
        setCameraStream(stream)
      } catch {
        if (cameraOpenRef.current && cameraSession === cameraSessionRef.current) {
          setCameraError('Kamera tidak dapat dipulihkan. Tutup lalu buka kamera kembali.')
        }
      }
    } finally {
      if (cameraSession === cameraSessionRef.current) setCameraSwitching(false)
    }
  }

  function capturePhoto() {
    const video = videoRef.current
    if (!video || video.videoWidth === 0 || video.videoHeight === 0) {
      setCameraError('Kamera belum siap. Coba lagi sebentar.')
      return
    }
    const canvas = document.createElement('canvas')
    canvas.width = video.videoWidth
    canvas.height = video.videoHeight
    const context = canvas.getContext('2d')
    if (!context) {
      setCameraError('Foto tidak dapat diproses di browser ini.')
      return
    }
    context.drawImage(video, 0, 0, canvas.width, canvas.height)
    canvas.toBlob(async (blob) => {
      if (!blob) {
        setCameraError('Foto tidak dapat diproses. Coba ambil ulang.')
        return
      }
      const file = new File([blob], `kunjungan-${Date.now()}.webp`, { type: 'image/webp' })
      await handlePhotoChange(file)
      closeCamera()
    }, 'image/webp', 0.9)
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!debtor || saving) return
    const blockedReason = phVisitBlockedReason(debtor.saldo_ph)
    if (blockedReason) {
      toast.error('Kunjungan tidak dapat dicatat', { description: blockedReason })
      return
    }
    if (!coordinates) {
      toast.error('Lokasi wajib diambil', { description: 'Izinkan akses lokasi browser dan ambil lokasi sebelum menyimpan kunjungan.' })
      return
    }
    if (!photoData || !photoMimeType) {
      toast.error('Foto kunjungan wajib dilampirkan', { description: 'Ambil foto atau pilih foto dari perangkat sebelum menyimpan kunjungan.' })
      return
    }
    if (needsPromise && (promiseAmountValue === null || maxPromiseAmount === null || promiseAmountValue > maxPromiseAmount)) {
      toast.error(maxPromiseAmount === null ? 'Batas saldo PH belum tersedia' : 'Nominal janji bayar melewati batas', {
        description: maxPromiseAmount === null
          ? 'Saldo PH setelah pembayaran belum tersedia untuk menentukan batas.'
          : `Nominal maksimal ${maxPromiseAmountLabel}.`,
      })
      return
    }
    setSaving(true)
    try {
      const visit = await createPhVisit(basePath, {
      ph_account_id: activeDebtor.id,
      nomor_rekening: activeDebtor.nomor_rekening,
      kode_tindakan: actionCode,
      jenis_tindakan: actionType,
      lokasi_tindakan: location,
      orang_ditemui: person,
      nama_orang_ditemui: personName.trim(),
      telepon_orang_ditemui: personPhone.trim(),
      keterangan: note.trim(),
      closing_date: activeDebtor.created || '',
      actual_date: activeDebtor.actual_date,
      ...(needsPromise ? { nominal_janji: promiseAmountValue?.toString() || '', tanggal_janji: promiseDate } : {}),
      latitude: coordinates.latitude,
      longitude: coordinates.longitude,
      foto_base64: photoData,
      foto_mime_type: photoMimeType,
    }, assignedOnly)
      clearPhDebtorCache()
      toast.success('Kunjungan tersimpan', { description: 'Catatan kini tersedia di riwayat sesuai cakupan akses.' })
      navigate(visitPath(visit, rangeQuery, assignedOnly))
    } catch (error) {
      toast.error('Kunjungan gagal disimpan', { description: error instanceof Error ? error.message : 'Periksa koneksi dan coba lagi.' })
    } finally {
      setSaving(false)
    }
  }

  return <div className="page-stack ph-visit-create-page">
    {activeDebtor.balance_pending && <div className="ph-amount-call-notice" role="status">Saldo PH terbaru sedang dimuat. Form sudah siap, tetapi penyimpanan akan aktif setelah saldo terverifikasi.</div>}
    <PhVisitMobileAccount debtor={debtor} />
    <Tabs value={visitTab} onValueChange={setVisitTab} className="ph-visit-create-tabs">
      <TabsList className="ph-visit-create-tab-list" aria-label="Form dan data rekening">
        <TabsTrigger value="form">Catat kunjungan</TabsTrigger>
        <TabsTrigger value="account">Informasi rekening</TabsTrigger>
      </TabsList>
      <TabsContent value="form" className="ph-visit-create-tab-content">
        <div className="ph-visit-form-layout">
          <Card className="panel-card ph-visit-form-card"><CardHeader className="panel-heading"><div><CardTitle>Hasil dan tindak lanjut</CardTitle><CardDescription>Catatan disimpan pada database Visitin lokal dan dikaitkan ke rekening PH ini.</CardDescription></div></CardHeader>
            <CardContent><form className="ph-visit-form" onSubmit={handleSubmit}>
              <section className="ph-visit-form-section"><div className="ph-visit-form-section-title"><span>01</span><div><strong>Hasil kunjungan</strong><small>Pilih kode tindakan, lokasi, dan orang yang ditemui.</small></div></div>
                <div className="ph-visit-form-grid">
                  <div className="form-field"><Label htmlFor="ph-visit-action-type">Jenis tindakan <span className="required-star">*</span></Label><Select value={actionType} onValueChange={setActionType} required><SelectTrigger id="ph-visit-action-type"><SelectValue /></SelectTrigger><SelectContent>{actionTypes.map((item) => <SelectItem key={item} value={item}>{item}</SelectItem>)}</SelectContent></Select></div>
                  <div className="form-field"><Label htmlFor="ph-visit-action">Kode tindakan <span className="required-star">*</span></Label><Select value={actionCode} onValueChange={setActionCode} required disabled={actionCatalogLoading || !!actionCatalogError}><SelectTrigger id="ph-visit-action"><SelectValue placeholder={actionCatalogLoading ? 'Memuat katalog tindakan…' : 'Pilih hasil kunjungan'} /></SelectTrigger><SelectContent><SelectGroup><SelectLabel>Contacted</SelectLabel>{actionCatalog.filter((item) => item.status_kunjungan === 'contacted').map((item) => <SelectItem key={item.kode_tindakan} value={item.kode_tindakan}>{item.kode_tindakan} · {item.nama_tindakan}</SelectItem>)}</SelectGroup><SelectGroup><SelectLabel>Non-contacted</SelectLabel>{actionCatalog.filter((item) => item.status_kunjungan === 'non_contacted').map((item) => <SelectItem key={item.kode_tindakan} value={item.kode_tindakan}>{item.kode_tindakan} · {item.nama_tindakan}</SelectItem>)}</SelectGroup></SelectContent></Select>{actionCatalogError && <span className="field-error" role="alert">{actionCatalogError}</span>}</div>
                  <div className="form-field"><Label htmlFor="ph-visit-location">Lokasi tindakan <span className="required-star">*</span></Label><Select value={location} onValueChange={setLocation} required><SelectTrigger id="ph-visit-location"><SelectValue placeholder="Pilih lokasi" /></SelectTrigger><SelectContent>{locations.map((item) => <SelectItem key={item} value={item}>{item === 'Rumah' ? 'Rumah debitur' : item === 'Kantor' ? 'Kantor bank' : item}</SelectItem>)}</SelectContent></Select></div>
                  <div className="form-field"><Label htmlFor="ph-visit-person">Orang ditemui <span className="required-star">*</span></Label><Select value={contactChoice !== 'new' && actionCode !== 'RKS' ? `saved:${contactChoice}` : person} onValueChange={(value) => { const contact = value.startsWith('saved:') ? savedContacts.find((item) => `saved:${item.key}` === value) : undefined; if (contact) { setContactChoice(contact.key); setPerson(contact.relation); setPersonName(contact.name); setPersonPhone(contact.phone || ''); return } setContactChoice('new'); setPerson(value); setPersonPhone(''); if (value === 'Debitur') setPersonName(debtor?.nama_nasabah?.trim() || ''); else setPersonName('') }} required disabled={actionCode === 'RKS' || actionCatalogLoading || !!actionCatalogError || !!peopleMetError}><SelectTrigger id="ph-visit-person"><SelectValue placeholder="Pilih orang yang ditemui" /></SelectTrigger><SelectContent>{actionCode !== 'RKS' && savedContacts.length > 0 && <><SelectGroup><SelectLabel>Kontak pernah ditemui</SelectLabel>{savedContacts.map((contact) => <SelectItem key={contact.key} value={`saved:${contact.key}`}>{contact.name} · {contact.relation}{contact.phone ? ` · ${contact.phone}` : ''}</SelectItem>)}</SelectGroup><SelectSeparator /></>}<SelectGroup><SelectLabel>Hubungan orang ditemui</SelectLabel>{peopleMet.map((item) => <SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>)}</SelectGroup></SelectContent></Select>{actionCode === 'RKS' ? <span className="field-hint">RKS mengisi orang ditemui sebagai “Tidak Ada”.</span> : peopleMetError ? <span className="field-error" role="alert">{peopleMetError}</span> : peopleMetUsingFallback ? <span className="field-hint">Memakai daftar sementara aplikasi karena katalog database belum terbaca.</span> : peopleMet.find((item) => item.value === person)?.hint && <span className="field-hint">{peopleMet.find((item) => item.value === person)?.hint}</span>}</div>
                  {person && person !== 'Tidak Ada' && actionCode !== 'RKS' && <div className="form-field ph-visit-person-phone-field"><Label htmlFor="ph-visit-person-name">Nama orang yang ditemui <span className="required-star">*</span></Label><Input id="ph-visit-person-name" autoComplete="name" maxLength={150} value={personName} onChange={(event) => { setPersonName(event.target.value); setContactChoice('new') }} placeholder="Masukkan nama orang yang ditemui" /></div>}
                  {person && <div className="form-field ph-visit-person-phone-field"><Label htmlFor="ph-visit-person-phone">{actionCode === 'RKS' ? 'Nomor telepon untuk tindak lanjut' : 'Nomor telepon orang ditemui'} <span className="field-optional">(opsional)</span></Label><Input id="ph-visit-person-phone" type="tel" inputMode="tel" autoComplete="tel" maxLength={30} value={personPhone} onChange={(event) => setPersonPhone(event.target.value)} placeholder="Contoh: 0812… atau +62…" /><span className="field-hint">Isi jika ada nomor yang bisa dihubungi untuk tindak lanjut.</span></div>}
                </div>
              </section>
              {needsPromise && <section className="ph-visit-form-section"><div className="ph-visit-form-section-title"><span>02</span><div><strong>Janji bayar</strong><small>Wajib untuk PTP, PET, PPK, LNS, dan RES.</small></div></div>
                <div className="ph-visit-form-grid"><div className="form-field"><Label htmlFor="ph-visit-promise-amount">Nominal janji bayar <span className="required-star">*</span></Label><div className="money-input-prefix"><span>Rp</span><Input id="ph-visit-promise-amount" type="text" inputMode="numeric" autoComplete="off" maxLength={24} value={promiseAmount} onChange={(event) => setPromiseAmount(formatIntegerAmountInput(event.target.value))} aria-describedby="ph-visit-promise-limit" aria-invalid={promiseAmountExceedsBalance || maxPromiseAmount === null} required /></div><span id="ph-visit-promise-limit" className={promiseAmountExceedsBalance || maxPromiseAmount === null ? 'field-error' : 'field-hint'}>{maxPromiseAmount === null ? 'Saldo PH setelah pembayaran belum tersedia untuk menentukan batas.' : promiseAmountExceedsBalance ? `Nominal melebihi batas maksimal ${maxPromiseAmountLabel}.` : `Maksimal ${maxPromiseAmountLabel} sesuai Saldo PH setelah pembayaran.`}</span></div><div className="form-field"><Label htmlFor="ph-visit-promise-date">Tanggal janji bayar <span className="required-star">*</span></Label><Input id="ph-visit-promise-date" type="date" value={promiseDate} onChange={(event) => setPromiseDate(event.target.value)} required /></div></div>
              </section>}
              <section className="ph-visit-form-section"><div className="ph-visit-form-section-title"><span>{needsPromise ? '03' : '02'}</span><div><strong>Catatan</strong><small>Ringkasan hasil di lapangan.</small></div></div><div className="form-field"><Label htmlFor="ph-visit-note">Keterangan <span className="required-star">*</span></Label><Textarea id="ph-visit-note" value={note} onChange={(event) => setNote(event.target.value)} placeholder="Tuliskan hasil kunjungan…" required minLength={3} rows={4} /></div></section>
              <section className="ph-visit-form-section"><div className="ph-visit-form-section-title"><span>{needsPromise ? '04' : '03'}</span><div><strong>Lokasi dan foto <span className="required-star">*</span></strong><small>Lokasi perangkat dan foto wajib sebelum kunjungan disimpan.</small></div></div>
                <div className="form-field"><Label htmlFor="ph-visit-device-location">Lokasi perangkat <span className="required-star">*</span></Label><div className="ph-visit-location-row"><div className="ph-visit-address-box"><MapPinned size={15} aria-hidden="true" /><span aria-live="polite" title={coordinates ? `Lintang ${coordinates.latitude.toFixed(6)}, bujur ${coordinates.longitude.toFixed(6)}` : undefined}>{coordinates ? `${coordinates.latitude.toFixed(6)}, ${coordinates.longitude.toFixed(6)}` : 'Lokasi belum diambil'}</span></div><Button id="ph-visit-device-location" type="button" size="sm" variant="outline" className="ph-visit-location-button" onClick={locateDevice} disabled={locating}><Navigation size={14} /> {locating ? 'Mengambil…' : locationPermissionDenied ? 'Minta izin lagi' : locationError ? 'Coba lagi' : coordinates ? 'Ulangi' : 'Ambil lokasi'}</Button></div><span className="field-hint">{locationError ? <span className="field-error" role="alert">{locationError}</span> : 'Browser akan meminta izin lokasi saat tombol ditekan.'}</span></div>
                <div className="form-field"><Label htmlFor="ph-visit-photo-upload">Foto kunjungan <span className="required-star">*</span></Label><div className="ph-visit-photo-actions"><Button type="button" variant="outline" onClick={() => void openCamera()} disabled={photoProcessing}><Camera size={15} /> Ambil foto</Button><Button type="button" variant="outline" onClick={() => photoInputRef.current?.click()} disabled={photoProcessing}><Upload size={15} /> Pilih foto</Button><Input ref={photoInputRef} id="ph-visit-photo-upload" className="sr-only" type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif" aria-label="Pilih foto dari perangkat" onChange={(event) => void handlePhotoChange(event.target.files?.[0])} /></div><span className="field-hint">{photoProcessing ? 'Mengompres foto…' : 'Wajib dilampirkan. Foto JPG/PNG/WebP/HEIC/HEIF maks. 10 MB; otomatis dikompres ke format yang didukung di bawah 1 MB.'}</span>{photoError && <span className="field-error" role="alert">{photoError}</span>}{photoData && <div className="ph-visit-photo-preview-wrap"><img className="ph-visit-photo-preview" src={photoData} alt={`Pratinjau foto kunjungan ${debtor.nama_nasabah || debtor.nomor_rekening}`} /><div className="ph-visit-photo-selected"><FileImage size={15} /><span>{photoName} · {Math.ceil(photoSize / 1024)} KB</span><Button type="button" variant="ghost" size="sm" onClick={() => void handlePhotoChange()}>Hapus foto</Button></div></div>}</div>
              </section>
              <div className="ph-visit-form-actions"><span><UserRound size={14} /> Petugas: {appContext?.user?.name || 'Pengguna aktif'}</span><div><Button asChild variant="outline"><Link to={withRangeQuery(accountPath(account, assignedOnly), rangeQuery)}>Batal</Link></Button><Button type="submit" className="primary-action" disabled={!!visitBlockedReason || saving || photoProcessing || actionCatalogLoading || !!actionCatalogError || !actionCode || !location || !person || (person !== 'Tidak Ada' && actionCode !== 'RKS' && !personName.trim()) || !note.trim() || !coordinates || !photoData || (needsPromise && (!promiseAmountDigits || !promiseDate || maxPromiseAmount === null || promiseAmountExceedsBalance))}>{saving ? 'Menyimpan…' : 'Simpan kunjungan'} <Check size={15} /></Button></div></div>
            </form></CardContent>
          </Card>
          <aside className="ph-visit-form-aside"><PhDebtorSummary debtor={debtor} promiseHistory={promiseHistory} account={account} rangeQuery={rangeQuery} assignedOnly={assignedOnly} /></aside>
        </div>
      </TabsContent>
      <TabsContent value="account" className="ph-visit-create-tab-content ph-visit-account-tab">
        <PhDebtorSummary debtor={debtor} promiseHistory={promiseHistory} account={account} rangeQuery={rangeQuery} assignedOnly={assignedOnly} />
      </TabsContent>
    </Tabs>
    <Dialog open={cameraOpen} onOpenChange={(open) => { if (!open) closeCamera() }}>
      <DialogContent className="ph-camera-dialog">
        <DialogHeader><DialogTitle>Ambil foto kunjungan</DialogTitle><DialogDescription>Foto hanya dikirim ke server Visitin saat kunjungan disimpan.</DialogDescription></DialogHeader>
        {cameraStream ? <video ref={videoRef} className="ph-camera-preview" autoPlay playsInline muted aria-label="Pratinjau kamera" /> : <div className="ph-camera-state" role="status"><Camera size={20} /><span>{cameraError || 'Menunggu kamera dibuka…'}</span></div>}
        {cameraError && cameraStream && <p className="field-error" role="alert">{cameraError}</p>}
        <DialogFooter><Button type="button" variant="outline" onClick={closeCamera}>Batal</Button>{cameraError && !cameraStream && <Button type="button" variant="outline" onClick={() => void openCamera()} disabled={cameraSwitching}><Camera size={15} /> Minta izin kamera lagi</Button>}<Button type="button" variant="outline" onClick={() => void switchCamera()} disabled={!cameraStream || cameraSwitching} aria-label={`Gunakan kamera ${cameraFacingMode === 'environment' ? 'depan' : 'belakang'}`}><SwitchCamera size={16} /><span>{cameraSwitching ? 'Mengganti…' : cameraFacingMode === 'environment' ? 'Depan' : 'Belakang'}</span></Button><Button type="button" onClick={capturePhoto} disabled={!cameraStream || cameraSwitching}><Camera size={15} /> Ambil foto</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  </div>
}

export function CollectionPhVisitRecapPage() {
  const basePath = (appContext?.basePath || '').replace(/\/$/, '')
  const [searchParams, setSearchParams] = useSearchParams()
  const initialClosingDate = searchParams.get('created') || '2026-11-30'
  const [search, setSearch] = useState(searchParams.get('q') || '')
  const [korwilFilter, setKorwilFilter] = useState(searchParams.get('korwil') || 'all')
  const [employeeFilter, setEmployeeFilter] = useState(searchParams.get('employee_id') || 'all')
  const [visitDateFilter, setVisitDateFilter] = useState(searchParams.get('visit_date') || '')
  const [debtorFilter, setDebtorFilter] = useState(searchParams.get('debtor') || '')
  const [accountFilter, setAccountFilter] = useState(searchParams.get('account') || '')
  const [actionCodeFilter, setActionCodeFilter] = useState(searchParams.get('visit_action_code') || '')
  const [locationFilter, setLocationFilter] = useState(searchParams.get('visit_location') || '')
  const [promiseAmountFilter, setPromiseAmountFilter] = useState(searchParams.get('promise_amount') || '')
  const [amountCallFilter, setAmountCallFilter] = useState(searchParams.get('amount_call') || '')
  const [phBalanceFilter, setPhBalanceFilter] = useState(searchParams.get('ph_balance') || '')
  const [sortBy, setSortBy] = useState(() => {
    const value = searchParams.get('sort_by') || ''
    return sortableVisitColumnIds.has(value) ? value : ''
  })
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>(searchParams.get('sort_dir') === 'asc' ? 'asc' : 'desc')
  const [officeFilter, setOfficeFilter] = useState(searchParams.get('kode_kantor') || 'all')
  const [closingDate, setClosingDate] = useState(initialClosingDate)
  const [actualDate, setActualDate] = useState(searchParams.get('actual_date') || defaultActualDate(initialClosingDate))
  const defaultRangeStart = `${todayJakarta().slice(0, 7)}-01`
  const legacyRangeStart = searchParams.get('range_start') || ''
  const initialVisitFrom = searchParams.get('visit_from') || legacyRangeStart || defaultRangeStart
  const initialVisitTo = searchParams.get('visit_to') || (legacyRangeStart ? searchParams.get('actual_date') || actualDate : todayJakarta())
  const [visitDateRange, setVisitDateRange] = useState<DataTableDateRange>(() => searchParams.get('visit_period') === 'all' ? null : inferVisitDatePreset(initialVisitFrom, initialVisitTo))
  const [writeoffYear, setWriteoffYear] = useState(searchParams.get('writeoff_year') || 'all')
  const [paymentStatus, setPaymentStatus] = useState(searchParams.get('payment_status') || 'all')
  const [visitStatus, setVisitStatus] = useState(searchParams.get('visit_status') || 'all')
  const [promiseAction, setPromiseAction] = useState(searchParams.get('promise_action') || 'all')
  const [promiseDateScope, setPromiseDateScope] = useState<'current_month' | 'all'>(searchParams.get('promise_date_scope') === 'all' ? 'all' : 'current_month')
  const [mappingStatus, setMappingStatus] = useState(searchParams.get('pic_status') || 'all')
  const [visitFrequency, setVisitFrequency] = useState(searchParams.get('visit_frequency') || 'all')
  const [kabupatenFilter, setKabupatenFilter] = useState(searchParams.get('kabupaten_kota') || 'all')
  const [kecamatanFilter, setKecamatanFilter] = useState(searchParams.get('kecamatan') || 'all')
  const [desaFilter, setDesaFilter] = useState(searchParams.get('desa') || 'all')
  const [page, setPage] = useState(Math.max(1, Number(searchParams.get('page')) || 1))
  const [perPage, setPerPage] = useState(Math.max(1, Number(searchParams.get('per_page')) || 25))
  const [exporting, setExporting] = useState(false)
  const [state, setState] = useState<VisitRequestState>('loading')
  const [data, setData] = useState<PhVisitListResponse | null>(null)
  const [comparison, setComparison] = useState<PhVisitSummaryResponse | null>(null)
  const [errorMessage, setErrorMessage] = useState('')
  const paramsKey = useMemo(() => {
    const params = new URLSearchParams({ page: String(page), per_page: String(perPage), created: closingDate, actual_date: actualDate })
    if (visitDateRange) {
      params.set('visit_from', visitDateRange.from)
      params.set('visit_to', visitDateRange.to)
    } else params.set('visit_period', 'all')
    if (search.trim()) params.set('q', search.trim())
    if (korwilFilter !== 'all') params.set('korwil', korwilFilter)
    if (employeeFilter !== 'all') params.set('employee_id', employeeFilter)
    if (visitDateFilter) params.set('visit_date', visitDateFilter)
    if (debtorFilter.trim()) params.set('debtor', debtorFilter.trim())
    if (accountFilter.trim()) params.set('account', accountFilter.trim())
    if (actionCodeFilter) params.set('visit_action_code', actionCodeFilter)
    if (locationFilter) params.set('visit_location', locationFilter)
    if (promiseAmountFilter.trim()) params.set('promise_amount', promiseAmountFilter.trim())
    if (amountCallFilter.trim()) params.set('amount_call', amountCallFilter.trim())
    if (phBalanceFilter.trim()) params.set('ph_balance', phBalanceFilter.trim())
    if (sortBy) {
      params.set('sort_by', sortBy)
      params.set('sort_dir', sortDirection)
    }
    if (officeFilter !== 'all') params.set('kode_kantor', officeFilter)
    params.set('writeoff_year', writeoffYear)
    params.set('payment_status', paymentStatus)
    params.set('visit_status', visitStatus)
    params.set('promise_action', promiseAction)
    params.set('promise_date_scope', promiseDateScope)
    params.set('pic_status', mappingStatus)
    params.set('visit_frequency', visitFrequency)
    if (kabupatenFilter !== 'all') params.set('kabupaten_kota', kabupatenFilter)
    if (kecamatanFilter !== 'all') params.set('kecamatan', kecamatanFilter)
    if (desaFilter !== 'all') params.set('desa', desaFilter)
    return params.toString()
  }, [page, perPage, closingDate, actualDate, visitDateRange, search, korwilFilter, employeeFilter, visitDateFilter, debtorFilter, accountFilter, actionCodeFilter, locationFilter, promiseAmountFilter, amountCallFilter, phBalanceFilter, sortBy, sortDirection, officeFilter, writeoffYear, paymentStatus, visitStatus, promiseAction, promiseDateScope, mappingStatus, visitFrequency, kabupatenFilter, kecamatanFilter, desaFilter])

  const kpiParamsKey = useMemo(() => {
    const params = new URLSearchParams(paramsKey)
    params.delete('page')
    params.delete('per_page')
    params.delete('sort_by')
    params.delete('sort_dir')
    params.delete('visit_date')
    return params.toString()
  }, [paramsKey])
  const comparisonPeriod = useMemo(() => priorVisitPeriod(visitDateRange), [visitDateRange])
  const comparisonParamsKey = useMemo(() => {
    if (!comparisonPeriod) return ''
    const params = new URLSearchParams(kpiParamsKey)
    params.set('visit_from', comparisonPeriod.from)
    params.set('visit_to', comparisonPeriod.to)
    params.delete('visit_period')
    params.set('page', '1')
    params.set('per_page', '25')
    return params.toString()
  }, [kpiParamsKey, comparisonPeriod])

  useEffect(() => {
    const nextParams = new URLSearchParams(paramsKey)
    if (nextParams.toString() !== searchParams.toString()) setSearchParams(nextParams, { replace: true })
  }, [paramsKey, searchParams, setSearchParams])

  useEffect(() => {
    const controller = new AbortController()
    setState('loading')
    setErrorMessage('')
    loadPhVisits(basePath, new URLSearchParams(paramsKey), controller.signal)
      .then((result) => {
        setData(result)
        if (result.filters.payment_status !== paymentStatus) setPaymentStatus(result.filters.payment_status)
        setState('ready')
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === 'AbortError') return
        const mapped = mapVisitRequestError(error)
        setState(mapped.state)
        setErrorMessage(mapped.message)
      })
    return () => controller.abort()
  }, [basePath, paramsKey, paymentStatus])

  useEffect(() => {
    if (!comparisonParamsKey) {
      setComparison(null)
      return
    }
    const controller = new AbortController()
    setComparison(null)
    loadPhVisitSummary(basePath, new URLSearchParams(comparisonParamsKey), controller.signal)
      .then((result) => setComparison(result))
      .catch((error: unknown) => { if (!(error instanceof DOMException && error.name === 'AbortError')) setComparison(null) })
    return () => controller.abort()
  }, [basePath, comparisonParamsKey])

  function updateSearch(value: string) {
    setSearch(value)
    setPage(1)
  }

  function updateEmployee(value: string) {
    setEmployeeFilter(value)
    setPage(1)
  }

  function updateColumnFilter(setter: (value: string) => void, value: string) {
    setter(value)
    setPage(1)
  }

  function updateServerSorting(sorting: DataTableServerSorting) {
    setSortBy(sorting?.id || '')
    setSortDirection(sorting?.desc ? 'desc' : 'asc')
    setPage(1)
  }

  function resetGeographyFilters() {
    setKabupatenFilter('all')
    setKecamatanFilter('all')
    setDesaFilter('all')
  }

  function updateOffice(value: string) {
    setOfficeFilter(value)
    setEmployeeFilter('all')
    resetGeographyFilters()
    setPage(1)
  }

  function updateKorwil(value: string) {
    setKorwilFilter(value)
    setOfficeFilter('all')
    setEmployeeFilter('all')
    resetGeographyFilters()
    setPage(1)
  }

  function updateClosingDate(value: string) {
    const nextClosingDate = value || '2026-11-30'
    setClosingDate(nextClosingDate)
    const nextRangeStart = nextDate(nextClosingDate)
    const nextActualDate = actualDate <= nextClosingDate || actualDate < nextRangeStart ? nextRangeStart : actualDate
    setActualDate(nextActualDate)
    resetGeographyFilters()
    setPage(1)
  }

  function updateVisitDateRange(range: DataTableDateRange) {
    setVisitDateRange(range)
    setPage(1)
  }

  function updateActualDate(value: string) {
    const nextActual = value || defaultActualDate(closingDate)
    if (nextActual <= closingDate) return
    setActualDate(nextActual)
    setPage(1)
  }

  function resetAdditionalFilters() {
    setEmployeeFilter('all')
    setVisitDateFilter('')
    setDebtorFilter('')
    setAccountFilter('')
    setActionCodeFilter('')
    setLocationFilter('')
    setPromiseAmountFilter('')
    setAmountCallFilter('')
    setPhBalanceFilter('')
    setClosingDate('2026-11-30')
    setActualDate(defaultActualDate('2026-11-30'))
    setWriteoffYear('all')
    setPaymentStatus('all')
    setVisitStatus('all')
    setPromiseAction('all')
    setPromiseDateScope('current_month')
    setMappingStatus('all')
    setVisitFrequency('all')
    setPerPage(25)
    resetGeographyFilters()
    setPage(1)
  }

  function updatePageSize(value: string) {
    setPerPage(Number(value))
    setPage(1)
  }

  async function downloadRecapExcel() {
    setExporting(true)
    try {
      const params = new URLSearchParams(paramsKey)
      params.set('page', '1')
      params.set('per_page', '100')
      const blob = await exportPhVisitRecapExcel(basePath, params)
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `rekap-kunjungan-ph-${closingDate}-${actualDate}.xlsx`
      link.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 0)
      toast.success(`Rekap ${countFormatter.format(summary.visit_count)} kunjungan berhasil diunduh.`)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Ekspor rekap kunjungan PH gagal dibuat.')
    } finally {
      setExporting(false)
    }
  }

  if (state === 'loading' && !data) return <PhPageLoading />
  if (state !== 'ready' && state !== 'loading') return <PhVisitRequestState state={state} message={errorMessage} basePath={basePath} title="Rekap kunjungan tidak ditemukan" />
  if (!data) return <PhPageLoading />

  const { items, summary, employees, offices, korwils, regions, pagination, amount_call: amountCall } = data
  const recapReturnTo = `/hapus-buku/kunjungan?${paramsKey}`
  const visitDetailParams = new URLSearchParams(paramsKey)
  visitDetailParams.set('return_to', recapReturnTo)
  const visitDetailQuery = visitDetailParams.toString()
  const serverColumnFilters: DataTableServerColumnFilter[] = [
    { id: 'visitDate', label: 'Waktu', value: visitDateFilter, onChange: (value) => updateColumnFilter(setVisitDateFilter, value), inputType: 'date' },
    { id: 'debtor', label: 'Debitur', value: debtorFilter, onChange: (value) => updateColumnFilter(setDebtorFilter, value), placeholder: 'Cari nama debitur' },
    { id: 'account', label: 'Rekening', value: accountFilter, onChange: (value) => updateColumnFilter(setAccountFilter, value), placeholder: 'Cari nomor rekening' },
    { id: 'actionCode', label: 'Hasil kunjungan', value: actionCodeFilter, onChange: (value) => updateColumnFilter(setActionCodeFilter, value), options: actionCodes },
    { id: 'location', label: 'Lokasi', value: locationFilter, onChange: (value) => updateColumnFilter(setLocationFilter, value), options: locations.map((value) => ({ value, label: value })) },
    { id: 'promiseAmount', label: 'Nominal janji', value: promiseAmountFilter, onChange: (value) => updateColumnFilter(setPromiseAmountFilter, value), placeholder: 'Cari nominal' },
    ...(amountCall.available ? [{ id: 'amountCall', label: 'Amount Call', value: amountCallFilter, onChange: (value: string) => updateColumnFilter(setAmountCallFilter, value), placeholder: 'Cari nominal' }] : []),
    ...(amountCall.available ? [{ id: 'phBalance', label: 'Saldo PH', value: phBalanceFilter, onChange: (value: string) => updateColumnFilter(setPhBalanceFilter, value), placeholder: 'Cari nominal' }] : []),
    { id: 'author', label: 'Petugas', value: employeeFilter === 'all' ? '' : employeeFilter, onChange: (value) => updateEmployee(value || 'all'), options: employees.map((employee) => ({ value: employee.id, label: employee.name })) },
  ]
  const columns: ColumnDef<PhVisit>[] = [
    { accessorKey: 'createdAt', id: 'visitDate', header: 'Waktu', cell: ({ row }) => <Link to={visitPath(row.original, visitDetailQuery)} className="ph-visit-time-link">{formatDateTime(row.original.createdAt)}</Link> },
    { accessorKey: 'debtorName', id: 'debtor', header: 'Debitur', cell: ({ row }) => { const visit = row.original; const address = [visit.address, visit.village, visit.district, visit.regency].filter((value) => value?.trim()).join(', '); return <Link to={accountPath(visit.account)} className="ph-visit-debtor-link"><strong>{visit.debtorName}</strong><small className="ph-visit-secondary" title={address || undefined}>{compactAddress(address) || 'Alamat belum tersedia'}</small></Link> } },
    { accessorKey: 'account', id: 'account', header: 'Rekening', cell: ({ row }) => <Link to={accountPath(row.original.account)} className="ph-visit-debtor-link"><strong>{row.original.account}</strong><small>{row.original.branchCode || '—'}{row.original.branchName ? ` · ${row.original.branchName}` : ''}</small></Link> },
    { accessorKey: 'actionCode', id: 'actionCode', header: 'Hasil kunjungan', enableSorting: false, cell: ({ row }) => { const { actionCode, actionType } = row.original; return <div className="ph-visit-action-result"><CollectionVisitActionBadge code={actionCode} /><small className="ph-visit-secondary">{actionName(actionCode)}{actionType ? ` · ${actionType}` : ''}</small></div> } },
    { accessorKey: 'location', id: 'location', header: 'Lokasi', enableSorting: false, cell: ({ row }) => <>{row.original.location}<small className="ph-visit-secondary">Ditemui: {[row.original.personName, row.original.personMet, row.original.personPhone].filter(Boolean).join(' · ')}</small></> },
    { accessorKey: 'promiseAmount', id: 'promiseAmount', header: 'Nominal janji', cell: ({ row }) => <>{row.original.promiseAmount ? formatPhCurrency(row.original.promiseAmount) : '—'}{row.original.promiseDate && <small className="ph-visit-secondary">Janji: {formatPhDate(row.original.promiseDate)}</small>}</> },
    { accessorKey: 'amountCall', id: 'amountCall', header: 'Amount Call', cell: ({ row }) => <>{formatPhCurrency(row.original.amountCall)}<small className="ph-visit-secondary">Terakhir: {formatPhDate(row.original.lastPaymentDate)}</small></> },
    { accessorKey: 'phBalance', id: 'phBalance', header: 'Saldo PH', cell: ({ row }) => <strong>{formatPhCurrency(row.original.phBalance)}</strong> },
    { accessorKey: 'author', id: 'author', header: 'Petugas' },
  ]
  const resetAllFilters = () => {
    setSearch('')
    setSortBy('')
    setSortDirection('desc')
    setKorwilFilter('all')
    setOfficeFilter('all')
    resetAdditionalFilters()
  }
  const filtersActive = search.trim() !== '' || korwilFilter !== 'all' || officeFilter !== 'all' || employeeFilter !== 'all' || Boolean(visitDateFilter || debtorFilter || accountFilter || actionCodeFilter || locationFilter || promiseAmountFilter || amountCallFilter || phBalanceFilter) || writeoffYear !== 'all' || paymentStatus !== 'all' || visitStatus !== 'all' || promiseAction !== 'all' || promiseDateScope !== 'current_month' || mappingStatus !== 'all' || visitFrequency !== 'all' || Boolean(kabupatenFilter !== 'all' || kecamatanFilter !== 'all' || desaFilter !== 'all') || closingDate !== '2026-11-30' || actualDate !== defaultActualDate('2026-11-30')
  const priorSummary = comparison?.summary
  const comparisonRange = comparisonPeriod ? {
    context: comparisonPeriod.label,
    title: `Dibanding ${new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Jakarta' }).format(new Date(`${comparisonPeriod.from}T00:00:00`))} sampai ${new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Jakarta' }).format(new Date(`${comparisonPeriod.to}T00:00:00`))}`,
  } : null
  const makeTrend = (current: number, previous: number, neutral = false) => {
    const difference = current - previous
    const percent = previous === 0 ? null : Math.round((Math.abs(difference) / previous) * 100)
    const amount = difference > 0 ? `+${countFormatter.format(difference)}` : countFormatter.format(difference)
    const label = difference === 0 ? '0%' : percent === null ? amount : `${amount} · ${percent}%`
    return { direction: difference > 0 ? 'up' as const : difference < 0 ? 'down' as const : 'flat' as const, icon: difference > 0 ? <ArrowUp size={14} /> : difference < 0 ? <ArrowDown size={14} /> : <Minus size={14} />, label, context: comparisonRange?.context, title: comparisonRange?.title, tone: neutral ? 'neutral' as const : difference > 0 ? 'positive' as const : difference < 0 ? 'negative' as const : 'neutral' as const }
  }
  const kpiItems: VisitinKpiItem[] = [
    { id: 'visits', label: 'Kunjungan', value: countFormatter.format(summary.visit_count), description: `Terpetakan ${countFormatter.format(summary.mapped_visit_count)} · belum ${countFormatter.format(summary.unmapped_visit_count)}`, icon: <MapPin size={16} />, trend: priorSummary && comparisonRange ? makeTrend(summary.visit_count, priorSummary.visit_count) : undefined, chart: priorSummary && comparisonRange ? [{ label: comparisonRange.context || 'Periode pembanding', value: priorSummary.visit_count }, { label: 'Periode ini', value: summary.visit_count }] : undefined },
    { id: 'debtors', label: 'Debitur dikunjungi', value: countFormatter.format(summary.debtor_count), icon: <UserRound size={16} />, trend: priorSummary && comparisonRange ? makeTrend(summary.debtor_count, priorSummary.debtor_count) : undefined, chart: priorSummary && comparisonRange ? [{ label: comparisonRange.context || 'Periode pembanding', value: priorSummary.debtor_count }, { label: 'Periode ini', value: summary.debtor_count }] : undefined },
    { id: 'employees', label: 'Petugas', value: countFormatter.format(summary.employee_count), icon: <UserRound size={16} />, trend: priorSummary && comparisonRange ? makeTrend(summary.employee_count, priorSummary.employee_count) : undefined, chart: priorSummary && comparisonRange ? [{ label: comparisonRange.context || 'Periode pembanding', value: priorSummary.employee_count }, { label: 'Periode ini', value: summary.employee_count }] : undefined },
    { id: 'promises', label: 'Nominal janji bayar', value: formatPhCurrency(summary.total_promise_amount), valueSize: 'compact', icon: <CalendarClock size={16} />, trend: priorSummary && comparisonRange ? makeTrend(Number(summary.total_promise_amount || 0), Number(priorSummary.total_promise_amount || 0)) : undefined, chart: priorSummary && comparisonRange ? [{ label: comparisonRange.context || 'Periode pembanding', value: Number(priorSummary.total_promise_amount || 0), formattedValue: formatPhCurrency(priorSummary.total_promise_amount) }, { label: 'Periode ini', value: Number(summary.total_promise_amount || 0), formattedValue: formatPhCurrency(summary.total_promise_amount) }] : undefined },
  ]
  const advancedFilters = <CollectionFiltersPopover
    korwils={korwils}
    offices={offices}
    korwilValue={korwilFilter}
    officeValue={officeFilter}
    standardTrigger
    additionalActiveCount={Number(closingDate !== '2026-11-30') + Number(actualDate !== defaultActualDate('2026-11-30')) + Number(perPage !== 25) + Number(writeoffYear !== 'all') + Number(paymentStatus !== 'all') + Number(visitStatus !== 'all') + Number(promiseAction !== 'all') + Number(mappingStatus !== 'all') + Number(visitFrequency !== 'all') + Number(kabupatenFilter !== 'all') + Number(kecamatanFilter !== 'all') + Number(desaFilter !== 'all')}
    onKorwilChange={updateKorwil}
    onOfficeChange={updateOffice}
    onResetAdditional={resetAdditionalFilters}
    filterItems={[
      { id: 'pic-status', label: 'Status mapping', active: mappingStatus !== 'all', content: <FilterMenuSelect inline id="ph-visit-pic-status" ariaLabel="Filter status mapping PH" value={mappingStatus} onValueChange={(value) => { setMappingStatus(value); setPage(1) }} options={[{ value: 'all', label: 'Semua mapping' }, { value: 'mapped', label: `Terpetakan (${countFormatter.format(summary.mapped_visit_count)})` }, { value: 'unmapped', label: `Belum dipetakan (${countFormatter.format(summary.unmapped_visit_count)})` }]} /> },
      { id: 'writeoff-year', label: 'Tahun hapus buku', active: writeoffYear !== 'all', content: <FilterMenuSelect inline id="ph-visit-writeoff-year" ariaLabel="Filter tahun hapus buku" value={writeoffYear} onValueChange={(value) => { setWriteoffYear(value); setPage(1) }} options={writeoffYearOptions()} /> },
      { id: 'payment-status', label: 'Status bayar', active: paymentStatus !== 'all', content: <FilterMenuSelect inline id="ph-visit-payment-status" ariaLabel="Filter status pembayaran" value={paymentStatus} onValueChange={(value) => { setPaymentStatus(value); setPage(1) }} options={[{ value: 'all', label: 'Semua status' }, { value: 'paid', label: 'Sudah bayar' }, { value: 'unpaid', label: 'Belum bayar' }]} /> },
      { id: 'visit-status', label: 'Status kunjungan terakhir', active: visitStatus !== 'all', content: <FilterMenuSelect inline id="ph-visit-last-status" ariaLabel="Filter status kunjungan terakhir" value={visitStatus} onValueChange={(value) => { setVisitStatus(value); setPage(1) }} options={[{ value: 'all', label: 'Semua status' }, { value: 'contacted', label: 'Contacted' }, { value: 'non_contacted', label: 'Non-contacted' }, { value: 'none', label: 'Belum ada kunjungan' }]} /> },
      { id: 'promise-action', label: 'Janji bayar terakhir', active: promiseAction !== 'all', content: <FilterMenuSelect inline id="ph-visit-promise-action" ariaLabel="Filter janji bayar terakhir dalam rentang" value={promiseAction} onValueChange={(value) => { setPromiseAction(value); setPage(1) }} options={[{ value: 'all', label: 'Semua status' }, { value: 'none', label: 'Belum ada janji' }, ...actionCodes.filter(({ value }) => ['PTP', 'PET', 'PPK', 'LNS', 'RES'].includes(value))]} /> },
      { id: 'visit-frequency', label: 'Frekuensi kunjungan', active: visitFrequency !== 'all', content: <FilterMenuSelect inline id="ph-visit-frequency" ariaLabel="Filter frekuensi kunjungan dalam rentang" value={visitFrequency} onValueChange={(value) => { setVisitFrequency(value); setPage(1) }} options={[{ value: 'all', label: 'Semua frekuensi' }, { value: '0', label: 'Belum dikunjungi' }, { value: '1', label: '1 kali' }, { value: '2_3', label: '2–3 kali' }, { value: '4_plus', label: '4 kali atau lebih' }]} /> },
      { id: 'kabupaten', label: 'Kabupaten / kota', active: kabupatenFilter !== 'all', content: <FilterMenuSelect inline id="ph-visit-kabupaten" ariaLabel="Filter kabupaten atau kota" value={kabupatenFilter} onValueChange={(value) => { setKabupatenFilter(value); setKecamatanFilter('all'); setDesaFilter('all'); setPage(1) }} options={[{ value: 'all', label: 'Semua kabupaten / kota' }, ...regions.kabupaten_kota.map((value) => ({ value, label: value }))]} /> },
      { id: 'kecamatan', label: 'Kecamatan', active: kecamatanFilter !== 'all', content: <FilterMenuSelect inline id="ph-visit-kecamatan" ariaLabel="Filter kecamatan" value={kecamatanFilter} onValueChange={(value) => { setKecamatanFilter(value); setDesaFilter('all'); setPage(1) }} disabled={kabupatenFilter === 'all'} options={[{ value: 'all', label: 'Semua kecamatan' }, ...regions.kecamatan.map((value) => ({ value, label: value }))]} /> },
      { id: 'desa', label: 'Desa', active: desaFilter !== 'all', content: <FilterMenuSelect inline id="ph-visit-desa" ariaLabel="Filter desa" value={desaFilter} onValueChange={(value) => { setDesaFilter(value); setPage(1) }} disabled={kabupatenFilter === 'all' || kecamatanFilter === 'all'} options={[{ value: 'all', label: 'Semua desa' }, ...regions.desa.map((value) => ({ value, label: value }))]} /> },
      { id: 'employee', label: 'Petugas', active: employeeFilter !== 'all', content: <FilterMenuSelect inline id="ph-visit-employee" ariaLabel="Filter petugas" value={employeeFilter} onValueChange={updateEmployee} options={[{ value: 'all', label: 'Semua petugas' }, ...employees.map((employee) => ({ value: employee.id, label: employee.name }))]} /> },
      { id: 'page-size', label: 'Jumlah baris', active: perPage !== 25, content: <FilterMenuSelect inline id="ph-visit-page-size" ariaLabel="Jumlah baris per halaman" value={String(perPage)} onValueChange={updatePageSize} options={[{ value: '25', label: '25 baris' }, { value: '50', label: '50 baris' }, { value: '100', label: '100 baris' }]} /> },
      { id: 'snapshot', label: 'Data snapshot', active: closingDate !== '2026-11-30' || actualDate !== defaultActualDate('2026-11-30'), content: <div className="ph-snapshot-filter-group" aria-label="Data snapshot">
        <label className="ph-created-filter"><span>Created · Closing</span><Input type="date" value={closingDate} aria-label="Tanggal Created Closing snapshot" onChange={(event) => updateClosingDate(event.target.value)} /></label>
        <label className="ph-created-filter"><span>Actual · Harian</span><Input type="date" value={actualDate} min={nextDate(closingDate)} aria-label="Tanggal Actual Harian" onChange={(event) => updateActualDate(event.target.value)} /></label>
      </div> },
    ]}
  />

  const promiseDateScopeToggle = <label className="ph-visit-promise-scope-toggle" title={promiseDateScope === 'all' ? 'Semua tanggal janji bayar' : 'Janji bayar bulan ini saja'}>
    <Checkbox checked={promiseDateScope === 'all'} onCheckedChange={(checked) => { setPromiseDateScope(checked === true ? 'all' : 'current_month'); setPage(1) }} aria-label="Hitung semua PTP" />
    <span><strong>PTP</strong></span>
  </label>

  return <div className="page-stack ph-visit-recap-page">
    <PageHeader title={collectionNavigationLabels.phVisits} />
    <VisitinKpis items={kpiItems} ariaLabel="Ringkasan rekap kunjungan PH" columns={4} className="ph-visit-recap-kpis" />
    <section className="credit-prospect-list" aria-busy={state === 'loading'}>
      <div className="credit-table-content">
        <VisitinTable
          ariaLabel="Daftar rekap kunjungan PH"
          columns={columns}
          data={items}
          variant="standard"
          enableSorting
          serverColumnFilters={serverColumnFilters}
          serverSorting={sortBy ? { id: sortBy, desc: sortDirection === 'desc' } : null}
          onServerSortingChange={updateServerSorting}
          externalFilterActive={filtersActive}
          onResetExternalFilters={resetAllFilters}
          toolbar={<div className="credit-search"><Search size={16} /><Input value={search} onChange={(event) => updateSearch(event.target.value)} placeholder="Cari di semua kolom…" aria-label="Cari di semua kolom rekap kunjungan PH" /></div>}
          dateFilter={{ getDate: (visit) => visit.createdAt, defaultPreset: 'month', server: true, value: visitDateRange, onChange: updateVisitDateRange }}
          toolbarAfterDate={<div className="collection-toolbar-actions">{promiseDateScopeToggle}<div className="ph-visit-promise-scope-actions">{advancedFilters}<Button type="button" variant="outline" size="icon" className="collection-toolbar-icon" aria-label="Unduh rekap kunjungan PH sebagai Excel" title="Unduh rekap Excel (.xlsx)" onClick={() => void downloadRecapExcel()} disabled={exporting || state !== 'ready'}><Download size={15} /></Button></div></div>}
          headerIcons={{ visitDate: CalendarClock, debtor: UserRound, account: CreditCard, actionCode: Check, location: MapPin, promiseAmount: Wallet, amountCall: Wallet, phBalance: Wallet, author: UserRound }}
          cellClassNames={{ promiseAmount: 'text-right', amountCall: 'text-right', phBalance: 'text-right' }}
          mobileCardMode="auto"
          renderMobileRow={({ original: visit }) => {
            const address = [visit.address, visit.village, visit.district, visit.regency].filter((value) => value?.trim()).join(', ')
            return <Link to={visitPath(visit, visitDetailQuery)} className="ph-visit-mobile-card ph-visit-recap-mobile-card">
              <div className="ph-visit-recap-mobile-heading">
                <div><strong>{visit.debtorName || 'Nama debitur tidak tersedia'}</strong><span>{visit.account} · Kantor {visit.branchCode || '—'}</span></div>
                <CollectionVisitActionBadge code={visit.actionCode} />
              </div>
              <div className="ph-visit-recap-mobile-meta">
                <span>{visit.author || 'Petugas tidak tersedia'}</span>
                <span>{visit.actionType || 'Jenis kunjungan tidak tersedia'} · {visit.location || 'Lokasi tidak tersedia'}</span>
                <span>Ditemui: {[visit.personName, visit.personMet, visit.personPhone].filter(Boolean).join(' · ')}</span>
                <span>{formatDateTime(visit.createdAt)}</span>
              </div>
              <span className="ph-visit-mobile-note" title={address || undefined}>{compactAddress(address) || 'Alamat belum tersedia'}</span>
              <div className="ph-visit-mobile-values">
                <span>Janji bayar<strong>{formatPhCurrency(visit.promiseAmount)}</strong><small>{visit.promiseDate ? `Janji: ${formatPhDate(visit.promiseDate)}` : 'Belum ada janji'}</small></span>
                <span>Amount Call<strong>{formatPhCurrency(visit.amountCall)}</strong><small>{visit.lastPaymentDate ? `Terakhir: ${formatPhDate(visit.lastPaymentDate)}` : 'Belum ada pembayaran'}</small></span>
                <span>Saldo PH<strong>{formatPhCurrency(visit.phBalance)}</strong></span>
              </div>
            </Link>
          }}
          emptyContent={<div className="credit-table-empty-content"><strong>{pagination.total_rows ? 'Tidak ada kunjungan yang cocok' : 'Belum ada catatan kunjungan PH'}</strong><span>{pagination.total_rows ? 'Ubah pencarian atau pilihan filter.' : 'Kunjungan yang disimpan pada rekening PH akan tampil di sini.'}</span></div>}
          pagination={{ pageIndex: pagination.page - 1, pageSize: pagination.per_page, pageCount: Math.max(1, pagination.total_pages), totalRows: pagination.total_rows, label: `Menampilkan ${pagination.total_rows ? (pagination.page - 1) * pagination.per_page + 1 : 0}–${Math.min(pagination.page * pagination.per_page, pagination.total_rows)} dari ${countFormatter.format(pagination.total_rows)} kunjungan`, pageSizeOptions: [25, 50, 100], onPageChange: (index) => setPage(index + 1), onPageSizeChange: (size) => updatePageSize(String(size)), statusText: 'Data diperbarui dari server' }}
        />
      </div>
    </section>
  </div>
}

function PhPageLoading() {
  return <div className="page-stack ph-page-loading" role="status" aria-label="Memuat detail rekening PH">
    <div className="ph-page-loading-heading">
      <Skeleton className="h-3 w-28" />
      <Skeleton className="h-7 w-56" />
      <Skeleton className="h-4 w-40" />
      <div><Skeleton className="h-10 w-24" /><Skeleton className="h-10 w-36" /></div>
    </div>
    <Card className="panel-card ph-page-loading-balance"><CardContent><Skeleton className="h-3 w-24" /><Skeleton className="mt-3 h-7 w-48" /><div><Skeleton className="h-12 w-full" /><Skeleton className="h-12 w-full" /></div></CardContent></Card>
    <div className="ph-page-loading-grid"><Card className="panel-card"><CardContent><Skeleton className="h-4 w-36" /><Skeleton className="mt-4 h-20 w-full" /><Skeleton className="mt-3 h-20 w-full" /></CardContent></Card><Card className="panel-card"><CardContent><Skeleton className="h-4 w-36" /><Skeleton className="mt-4 h-16 w-full" /><Skeleton className="mt-3 h-16 w-full" /></CardContent></Card></div>
  </div>
}

function PhNotFound({ assignedOnly = false }: { assignedOnly?: boolean }) {
  return <Card className="ph-request-card"><CardContent className="ph-request-state"><Search size={20} /><strong>Rekening PH tidak ditemukan</strong><p>Rekening mungkin tidak tersedia atau berada di luar cakupan akses akun.</p><Button asChild variant="outline"><Link to={assignedOnly ? '/hapus-buku/account-handle' : '/hapus-buku'}><ArrowLeft size={15} /> Kembali ke daftar PH</Link></Button></CardContent></Card>
}

function PhVisitNotFound({ account, assignedOnly = false }: { account: string; assignedOnly?: boolean }) {
  return <Card className="ph-request-card"><CardContent className="ph-request-state"><Search size={20} /><strong>Catatan kunjungan tidak tersedia</strong><p>Catatan mungkin tidak ada, rekeningnya berbeda, atau berada di luar cakupan akses akun.</p><Button asChild variant="outline"><Link to={`${accountPath(account, assignedOnly)}/riwayat`}><ArrowLeft size={15} /> Kembali ke riwayat</Link></Button></CardContent></Card>
}
