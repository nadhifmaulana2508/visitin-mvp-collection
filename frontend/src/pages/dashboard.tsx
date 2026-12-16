import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, Check, CircleDot, Clock3, HandCoins, ShieldAlert, WalletCards } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { appContext } from '@/lib/app-context'
import { lineInfo, lineOrder, type CollectionLine } from '@/lib/demo-data'
import { loadCollectionSegment, type CollectionSegment, type CollectionSegmentListResponse } from '@/lib/collection-segment-api'
import { loadPhList, type PhListResponse } from '@/lib/collection-ph-api'
import { loadPhVisits, type PhVisitListResponse } from '@/lib/collection-ph-visit-api'
import { loadCreditVisits, type CreditVisitListResponse } from '@/lib/collection-credit-visit-api'
import { CollectionFiltersPopover } from '@/components/collection-office-filter'
import { DashboardDateRangeControls, closingDateForRange, defaultDashboardDateRange, type DashboardDateRange } from '@/components/dashboard-date-range'

type SourceResult<T> = { data: T | null; error: string | null }
type DashboardSnapshot = {
  ph: SourceResult<PhListResponse>
  segments: Partial<Record<CollectionSegment, SourceResult<CollectionSegmentListResponse>>>
  phVisits: SourceResult<PhVisitListResponse>
  creditVisits: SourceResult<CreditVisitListResponse>
}

type DashboardDebtor = {
  id: string
  line: CollectionLine
  href: string
  account: string
  name: string
  branch: string
  status: string
  detail: string
  metaValue: string
  score: number
}

type DashboardActivity = {
  id: string
  href: string
  line: string
  title: string
  debtor: string
  account: string
  createdAt: string
}

const countFormatter = new Intl.NumberFormat('id-ID')
const moneyFormatter = new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 })
const emptySource = <T,>(): SourceResult<T> => ({ data: null, error: null })

function formatDate(value: string) {
  const date = new Date(`${value}T00:00:00+07:00`)
  return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta', day: '2-digit', month: 'short', year: 'numeric',
  }).format(date)
}

function formatDateTimeWib(value: string) {
  const date = new Date(parseDateTimeWib(value))
  return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta', dateStyle: 'medium', timeStyle: 'short',
  }).format(date)
}

function parseDateTimeWib(value: string) {
  const datePart = value.includes('T') ? value : value.replace(' ', 'T')
  return /(?:Z|[+-]\d{2}:\d{2})$/i.test(datePart) ? datePart : `${datePart}+07:00`
}

function numberValue(value: number | string | null | undefined): number | null {
  if (value === null || value === undefined || value === '') return null
  const number = Number(value)
  return Number.isFinite(number) ? number : null
}

function countText(value: number | string | null | undefined) {
  const number = numberValue(value)
  return number === null ? '—' : countFormatter.format(number)
}

function moneyText(value: number | string | null | undefined) {
  const number = numberValue(value)
  return number === null ? '—' : moneyFormatter.format(number)
}

async function capture<T>(request: Promise<T>): Promise<SourceResult<T>> {
  try {
    return { data: await request, error: null }
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') return emptySource<T>()
    return { data: null, error: error instanceof Error ? error.message : 'Data gagal dimuat.' }
  }
}

function sourceForLine(snapshot: DashboardSnapshot | null, line: CollectionLine) {
  if (!snapshot) return undefined
  return line === 'hapus-buku' ? snapshot.ph : snapshot.segments[line.toUpperCase() as CollectionSegment]
}

function lineCount(snapshot: DashboardSnapshot | null, line: CollectionLine) {
  if (line === 'hapus-buku') return numberValue(snapshot?.ph.data?.summary.total_accounts)
  return numberValue(snapshot?.segments[line.toUpperCase() as CollectionSegment]?.data?.summary.total_noa)
}

function lineError(snapshot: DashboardSnapshot | null, line: CollectionLine) {
  return sourceForLine(snapshot, line)?.error || null
}

function createPriorityDebtors(snapshot: DashboardSnapshot | null, closingDate: string, actualDate: string, rangeStart: string): DashboardDebtor[] {
  if (!snapshot) return []
  const debtors: DashboardDebtor[] = []
  const phRows = snapshot.ph.data?.items || []

  for (const debtor of phRows) {
    const account = debtor.nomor_rekening
    if (!account) continue
    const visitLabel = debtor.visit_frequency === 0
      ? 'Belum dikunjungi'
      : debtor.last_visit_status === 'non_contacted' ? 'Belum bertemu' : 'Sudah dikunjungi'
    const paymentLabel = debtor.payment_status === 'paid' ? 'Sudah bayar' : debtor.payment_status === 'unpaid' ? 'Belum bayar' : visitLabel
    const score = (debtor.visit_frequency === 0 ? 20_000 : 0)
      + (debtor.last_visit_status === 'non_contacted' ? 5_000 : 0)
      + (debtor.payment_status === 'unpaid' ? 1_000 : 0)
    const params = new URLSearchParams({ created: closingDate, actual_date: actualDate, range_start: rangeStart })
    debtors.push({
      id: `ph:${debtor.kode_kantor || ''}:${account}`,
      line: 'hapus-buku',
      href: `/collection/hapus-buku/${encodeURIComponent(account)}?${params.toString()}`,
      account,
      name: debtor.nama_nasabah || 'Nama tidak tersedia',
      branch: debtor.nama_kantor || `Kantor ${debtor.kode_kantor || '—'}`,
      status: paymentLabel,
      detail: `${countText(debtor.visit_frequency)} kunjungan pada periode ini`,
      metaValue: 'PH',
      score,
    })
  }

  for (const segment of ['BE', 'FE', 'SC'] as const) {
    const rows = snapshot.segments[segment]?.data?.items || []
    const line = segment.toLowerCase() as CollectionLine
    for (const item of rows) {
      if (!item.kode_kantor || !item.no_rekening) continue
      const daysPastDue = numberValue(item.hari_menunggak_actual)
      const paid = item.status_pembayaran === 'SUDAH_BAYAR'
      const params = new URLSearchParams({
        closing_date: closingDate,
        actual_date: actualDate,
        hitung_berdasarkan: 'baki_debet',
      })
      debtors.push({
        id: `${segment}:${item.kode_kantor}:${item.no_rekening}`,
        line,
        href: `/collection/${line}/${encodeURIComponent(item.kode_kantor)}/${encodeURIComponent(item.no_rekening)}?${params.toString()}`,
        account: item.no_rekening,
        name: item.nama_nasabah || 'Nama tidak tersedia',
        branch: item.nama_kantor || `Kantor ${item.kode_kantor}`,
        status: paid ? 'Sudah bayar' : item.status_pembayaran === 'BELUM_BAYAR' ? 'Belum bayar' : 'Status tidak tersedia',
        detail: `${lineInfo[line].short} · ${daysPastDue === null ? 'DPD tidak tersedia' : `${countText(daysPastDue)} hari`}`,
        metaValue: daysPastDue === null ? '—' : `${countText(daysPastDue)} hari`,
        score: (daysPastDue ?? 0) + (paid ? 0 : 20),
      })
    }
  }

  const uniqueDebtors = new Map<string, DashboardDebtor>()
  for (const debtor of debtors) {
    const identity = debtor.line === 'hapus-buku'
      ? debtor.id
      : `credit:${debtor.id.split(':').slice(1).join(':')}`
    const current = uniqueDebtors.get(identity)
    if (!current || debtor.score > current.score) uniqueDebtors.set(identity, debtor)
  }

  return [...uniqueDebtors.values()].sort((a, b) => b.score - a.score).slice(0, 4)
}

function createRecentActivities(snapshot: DashboardSnapshot | null, closingDate: string, actualDate: string, rangeStart: string): DashboardActivity[] {
  if (!snapshot) return []
  const activities: DashboardActivity[] = []

  for (const visit of snapshot.phVisits.data?.items || []) {
    const params = new URLSearchParams({ created: closingDate, actual_date: actualDate, range_start: rangeStart })
    activities.push({
      id: `ph-visit:${visit.id}`,
      href: `/collection/hapus-buku/${encodeURIComponent(visit.account)}/riwayat?${params.toString()}`,
      line: 'PH',
      title: [visit.actionType, visit.actionCode].filter(Boolean).join(' · ') || 'Aktivitas PH',
      debtor: visit.debtorName || 'Nama tidak tersedia',
      account: visit.account,
      createdAt: visit.createdAt,
    })
  }

  for (const visit of snapshot.creditVisits.data?.items || []) {
    activities.push({
      id: `credit-visit:${visit.id}`,
      href: `/collection/kredit/kunjungan/${encodeURIComponent(visit.id)}`,
      line: visit.segment || 'Kredit',
      title: [visit.action_type, visit.action_code].filter(Boolean).join(' · ') || 'Aktivitas kredit',
      debtor: visit.debtor_name || 'Nama tidak tersedia',
      account: visit.account,
      createdAt: visit.created_at || '',
    })
  }

  return activities
    .sort((a, b) => {
      const timeA = Date.parse(parseDateTimeWib(a.createdAt))
      const timeB = Date.parse(parseDateTimeWib(b.createdAt))
      return (Number.isFinite(timeB) ? timeB : 0) - (Number.isFinite(timeA) ? timeA : 0)
    })
    .slice(0, 3)
}

function statusClass(status: string) {
  if (status === 'Sudah bayar') return 'done'
  if (status === 'Janji bayar') return 'promise'
  if (status === 'Belum bayar' || status === 'Belum dikunjungi' || status === 'Belum bertemu') return 'followup'
  return 'monitor'
}

export function DashboardPage() {
  const basePath = (appContext?.basePath || '').replace(/\/$/, '')
  const [snapshot, setSnapshot] = useState<DashboardSnapshot | null>(null)
  const [loading, setLoading] = useState(true)
  const [amountRefreshPending, setAmountRefreshPending] = useState(false)
  const [defaultDateRange] = useState<DashboardDateRange>(defaultDashboardDateRange)
  const [dateRange, setDateRange] = useState<DashboardDateRange>(defaultDateRange)
  const [officeFilters, setOfficeFilters] = useState({ korwil: 'all', office: 'all', picEmployee: 'all' })
  const rangeStart = dateRange.start
  const actualDate = dateRange.end
  const closingDate = useMemo(() => closingDateForRange(actualDate), [actualDate])
  const accessibleLines = useMemo<CollectionLine[]>(
    () => appContext?.menuAccess?.collection?.['hapus-buku'] === false ? [] : ['hapus-buku'],
    [],
  )
  const accessibleSegments = useMemo(
    () => accessibleLines
      .filter((line): line is Exclude<CollectionLine, 'hapus-buku'> => line !== 'hapus-buku')
      .map((line) => line.toUpperCase() as CollectionSegment),
    [accessibleLines],
  )
  const canLoadPh = accessibleLines.includes('hapus-buku')
  const canLoadPhVisits = appContext?.menuAccess?.phVisits !== false
  const canLoadCreditVisits = accessibleSegments.length > 0

  useEffect(() => {
    const controller = new AbortController()
    const initialSegments: DashboardSnapshot['segments'] = {}
    for (const segment of accessibleSegments) initialSegments[segment] = emptySource<CollectionSegmentListResponse>()
    setSnapshot({
      ph: emptySource<PhListResponse>(),
      segments: initialSegments,
      phVisits: emptySource<PhVisitListResponse>(),
      creditVisits: emptySource<CreditVisitListResponse>(),
    })
    setLoading(true)
    setAmountRefreshPending(false)

    const phParams = new URLSearchParams({
      page: '1', per_page: '25', created: closingDate, actual_date: actualDate, range_start: rangeStart, writeoff_year: 'all', lightweight: '1',
    })
    if (officeFilters.korwil !== 'all') phParams.set('korwil', officeFilters.korwil)
    if (officeFilters.office !== 'all') phParams.set('kode_kantor', officeFilters.office)
    if (officeFilters.picEmployee !== 'all') phParams.set('pic_employee_id', officeFilters.picEmployee)
    const fastPhParams = new URLSearchParams(phParams)
    fastPhParams.set('fast', '1')
    const creditVisitParams = new URLSearchParams({
      closing_date: closingDate, actual_date: actualDate, page: '1', per_page: '25',
    })
    const phVisitParams = new URLSearchParams({
      created: closingDate, actual_date: actualDate, range_start: rangeStart, page: '1', per_page: '25', lightweight: '1',
    })
    if (officeFilters.korwil !== 'all') phVisitParams.set('korwil', officeFilters.korwil)
    if (officeFilters.office !== 'all') phVisitParams.set('kode_kantor', officeFilters.office)
    if (officeFilters.picEmployee !== 'all') phVisitParams.set('pic_employee_id', officeFilters.picEmployee)
    creditVisitParams.set('lightweight', '1')

    async function loadDashboard() {
      const requests: Promise<void>[] = []
      const updateSnapshot = (update: (current: DashboardSnapshot) => DashboardSnapshot) => {
        if (controller.signal.aborted) return
        setSnapshot((current) => current ? update(current) : current)
      }

      if (canLoadPh) requests.push(capture(loadPhList(basePath, fastPhParams, controller.signal)).then((ph) => {
        updateSnapshot((current) => ({ ...current, ph }))
        const needsAmountRefresh = Boolean(ph.data && (
          !ph.data.amount_call.available
          || ph.data.amount_call.stale
          || ph.data.balance_amount_call?.available === false
          || ph.data.balance_amount_call?.stale === true
        ))
        if (needsAmountRefresh) {
          setAmountRefreshPending(true)
          void capture(loadPhList(basePath, new URLSearchParams(phParams), controller.signal)).then((refreshedPh) => {
            updateSnapshot((current) => ({ ...current, ph: refreshedPh }))
            if (!controller.signal.aborted) setAmountRefreshPending(false)
          })
        }
      }))

      for (const segment of accessibleSegments) {
        const params = new URLSearchParams({
          closing_date: closingDate,
          actual_date: actualDate,
          hitung_berdasarkan: 'baki_debet',
          status_pembayaran: 'semua',
          page: '1',
          limit: '25',
        })
        requests.push(capture(loadCollectionSegment(basePath, segment, params, controller.signal)).then((result) => {
          updateSnapshot((current) => ({ ...current, segments: { ...current.segments, [segment]: result } }))
        }))
      }

      if (canLoadCreditVisits) requests.push(capture(loadCreditVisits(basePath, creditVisitParams, controller.signal)).then((creditVisits) => {
        updateSnapshot((current) => ({ ...current, creditVisits }))
      }))

      if (canLoadPhVisits) requests.push(capture(loadPhVisits(basePath, phVisitParams, controller.signal)).then((phVisits) => {
        updateSnapshot((current) => ({ ...current, phVisits }))
      }))

      await Promise.all(requests)
      if (controller.signal.aborted) return
      setLoading(false)
    }

    void loadDashboard()
    return () => controller.abort()
  }, [actualDate, accessibleSegments, basePath, canLoadCreditVisits, canLoadPh, canLoadPhVisits, closingDate, officeFilters, rangeStart])

  const job = `${appContext?.user?.jobPosition || ''} ${appContext?.user?.group || ''}`.toLocaleLowerCase('id-ID')
  const isLeader = /pimpinan|kepala|korwil|direktur|pusat|pemimpin/.test(job)
  const isCreditOfficer = /kredit/.test(job) && !/remedial/.test(job)
  const preferredLines: CollectionLine[] = isCreditOfficer ? ['sc'] : isLeader ? lineOrder : ['be', 'fe']
  const dashboardLine = preferredLines.find((line) => accessibleLines.includes(line)) || accessibleLines[0] || 'hapus-buku'
  const title = isLeader ? 'Pantau portofolio PH' : 'Agenda tindak lanjut PH'

  const portfolioLinesForUniqueCount = accessibleLines.filter((line) => line !== 'be' || !accessibleLines.includes('fe'))
  const portfolioCounts = portfolioLinesForUniqueCount.map((line) => lineCount(snapshot, line))
  const totalAccounts = snapshot && portfolioCounts.length > 0 && portfolioCounts.every((value) => value !== null)
    ? portfolioCounts.reduce<number>((total, value) => total + (value || 0), 0)
    : null
  const accountsPending = portfolioLinesForUniqueCount.some((line) => {
    const source = sourceForLine(snapshot, line)
    return !source?.data && !source?.error
  })

  const phBalance = numberValue(snapshot?.ph.data?.summary.total_saldo_ph)
  const phBalancePending = canLoadPh && !snapshot?.ph.data && !snapshot?.ph.error
  const phAmountCallAvailable = snapshot?.ph.data?.amount_call.available === true
  const phAmountCall = numberValue(snapshot?.ph.data?.summary.total_amount_call)
  const phEstimatedReward = numberValue(snapshot?.ph.data?.summary.total_estimated_reward)
  const amountLoading = loading || amountRefreshPending

  const visitSources: Array<SourceResult<PhVisitListResponse> | SourceResult<CreditVisitListResponse>> = []
  if (canLoadPhVisits) visitSources.push(snapshot?.phVisits || emptySource<PhVisitListResponse>())
  if (canLoadCreditVisits) visitSources.push(snapshot?.creditVisits || emptySource<CreditVisitListResponse>())
  const visitsPending = visitSources.some((source) => !source.data && !source.error)
  const visitCounts = visitSources.map((source) => numberValue(source.data?.summary.visit_count))
  const totalVisits = snapshot && visitCounts.length > 0 && visitCounts.every((value) => value !== null)
    ? visitCounts.reduce<number>((total, value) => total + (value || 0), 0)
    : null

  const priorityDebtors = useMemo(
    () => createPriorityDebtors(snapshot, closingDate, actualDate, rangeStart),
    [actualDate, closingDate, rangeStart, snapshot],
  )
  const recentActivities = useMemo(
    () => createRecentActivities(snapshot, closingDate, actualDate, rangeStart),
    [actualDate, closingDate, rangeStart, snapshot],
  )
  const portfolioErrors = accessibleLines.map((line) => lineError(snapshot, line)).filter((error): error is string => Boolean(error))
  const activityErrors = [
    canLoadPhVisits ? snapshot?.phVisits.error : null,
    canLoadCreditVisits ? snapshot?.creditVisits.error : null,
  ].filter((error): error is string => Boolean(error))
  const scopeLabels = [
    snapshot?.ph.data?.scope.label,
    ...accessibleSegments.map((segment) => snapshot?.segments[segment]?.data?.scope?.label),
  ].filter((label): label is string => typeof label === 'string' && label.trim() !== '')
  const firstScopeLabel = scopeLabels[0] || 'Sesuai hak akses akun'
  const dashboardOffices = snapshot?.ph.data?.offices || []
  const dashboardKorwils = snapshot?.ph.data?.korwils || []
  const dashboardEmployees = snapshot?.ph.data?.pic_employees || []
  const dateRangeFilterActive = dateRange.start !== defaultDateRange.start || dateRange.end !== defaultDateRange.end

  return (
    <div className="page-stack">
      <div className="dashboard-filter-toolbar">
        <h1 className="dashboard-page-title">Dashboard</h1>
        <CollectionFiltersPopover
          offices={dashboardOffices}
          korwils={dashboardKorwils}
          korwilValue={officeFilters.korwil}
          officeValue={officeFilters.office}
          panelClassName="dashboard-filter-panel"
          additionalActiveCount={Number(officeFilters.picEmployee !== 'all') + Number(dateRangeFilterActive)}
          onKorwilChange={(korwil) => setOfficeFilters((current) => ({ ...current, korwil, office: 'all', picEmployee: 'all' }))}
          onOfficeChange={(office) => setOfficeFilters((current) => ({ ...current, office, picEmployee: 'all' }))}
          onResetAdditional={() => {
            setOfficeFilters((current) => ({ ...current, picEmployee: 'all' }))
            setDateRange(defaultDateRange)
          }}
        >
          <div className="collection-filter-extra-grid">
            <div className="collection-filter-full-width">
              <DashboardDateRangeControls range={dateRange} closingDate={closingDate} onChange={setDateRange} />
            </div>
            <label className="dashboard-filter-field collection-filter-full-width">
              <span>Petugas PIC</span>
              <select value={officeFilters.picEmployee} onChange={(event) => setOfficeFilters((current) => ({ ...current, picEmployee: event.target.value }))}>
                <option value="all">Semua petugas</option>
                {dashboardEmployees.map((employee) => <option value={employee.employee_id} key={employee.employee_id}>{employee.employee_name} · {employee.assigned_count}</option>)}
              </select>
            </label>
          </div>
        </CollectionFiltersPopover>
      </div>
      <div className="dashboard-stats">
        <Card className="stat-card dashboard-portfolio-stat">
          <CardContent className="dashboard-portfolio-content">
            <div className="dashboard-portfolio-metric">
              <div className="stat-icon tone-blue"><WalletCards size={17} /></div>
              <div className="dashboard-portfolio-copy">
                <span className="stat-label">Rekening PH dalam cakupan</span>
                <strong className="dashboard-portfolio-value">{accountsPending ? '…' : countText(totalAccounts)}</strong>
                <span className="dashboard-portfolio-detail">{accountsPending ? 'Memuat daftar rekening' : 'Sesuai hak akses akun'}</span>
              </div>
            </div>
            <div className="dashboard-portfolio-divider" />
            <div className="dashboard-portfolio-metric">
              <div className="stat-icon tone-violet"><Clock3 size={17} /></div>
              <div className="dashboard-portfolio-copy">
                <span className="stat-label">Saldo PH</span>
                <strong className="dashboard-portfolio-value">{phBalancePending ? '…' : moneyText(phBalance)}</strong>
                <span className="dashboard-portfolio-detail">{!canLoadPh ? 'Tidak ada akses Hapus Buku' : phBalancePending ? 'Memuat saldo PH' : snapshot?.ph.data?.balance_amount_call?.available ? 'Closing dikurangi pembayaran 1–akhir bulan' : snapshot?.ph.error || snapshot?.ph.data?.balance_amount_call?.message || 'Amount Call belum tersedia'}</span>
              </div>
            </div>
          </CardContent>
        </Card>
        <StatCard label="Amount Collect" value={phAmountCallAvailable ? moneyText(phAmountCall) : amountLoading ? '…' : '—'} detail={`${formatDate(rangeStart)}–${formatDate(actualDate)}`} icon={<HandCoins size={18} />} tone="green" />
        <StatCard label="Kunjungan PH pada rentang" value={visitsPending ? '…' : countText(totalVisits)} detail={visitSources.length === 0 ? 'Tidak ada akses aktivitas' : `${formatDate(rangeStart)}–${formatDate(actualDate)} WIB`} icon={<Check size={18} />} tone="green" />
        <StatCard label="Estimasi reward" value={phAmountCallAvailable ? moneyText(phEstimatedReward) : amountLoading ? '…' : '—'} detail="Dihitung dari Amount Collect rentang" icon={<CircleDot size={18} />} tone="amber" />
      </div>

      <div className="dashboard-panels">
        <Card className="panel-card task-panel">
          <CardHeader className="panel-heading">
            <div><CardTitle>{title}</CardTitle><CardDescription>{firstScopeLabel} · data dari API sesuai hak akses</CardDescription></div>
            <Badge variant="outline" className="subtle-badge"><CircleDot size={12} /> PH</Badge>
          </CardHeader>
          <CardContent className="task-list">
            {accountsPending && priorityDebtors.length === 0 && <p className="empty-note">Menghubungkan ke sumber data portofolio…</p>}
            {priorityDebtors.map((debtor, index) => (
              <Link to={debtor.href} className="task-row" key={debtor.id}>
                <div className={`task-priority priority-${index + 1}`}>{String(index + 1).padStart(2, '0')}</div>
                <div className="task-main">
                  <div className="task-title-row"><strong>{debtor.name}</strong><Badge className={`status-badge status-${statusClass(debtor.status)}`}>{debtor.status}</Badge></div>
                  <span>{debtor.account} <i>·</i> {debtor.branch}</span>
                </div>
                <div className="task-meta"><strong>{debtor.metaValue}</strong><span>{debtor.detail}</span></div>
                <ArrowRight className="task-arrow" size={16} />
              </Link>
            ))}
            {!accountsPending && priorityDebtors.length === 0 && <p className="empty-note">
              {accessibleLines.length === 0
                ? 'Akun ini belum memiliki akses ke lini penagihan.'
                : portfolioErrors.length
                  ? 'Data rekening belum dapat dimuat dari API. Coba muat ulang atau periksa konfigurasi sumber data.'
                  : 'Belum ada rekening pada cakupan yang dapat ditampilkan.'}
            </p>}
            {!loading && priorityDebtors.length > 0 && portfolioErrors.length > 0 && <p className="empty-note">Sebagian lini belum dapat dimuat: {portfolioErrors[0]}</p>}
          </CardContent>
          <div className="panel-card-footer">
            <span>Closing {formatDate(closingDate)} · Actual {formatDate(actualDate)} WIB</span>
            <Button asChild variant="ghost" size="sm"><Link to={`/collection/${dashboardLine}`}>Lihat daftar <ArrowRight size={14} /></Link></Button>
          </div>
        </Card>

        <div className="dashboard-side-stack">
          <Card className="panel-card portfolio-panel">
            <CardHeader className="panel-heading compact-heading">
              <div><CardTitle>Cakupan PH</CardTitle><CardDescription>Jumlah rekening dari API · {firstScopeLabel}</CardDescription></div>
              <ShieldAlert size={18} className="panel-icon" />
            </CardHeader>
            <CardContent className="line-coverage-list">
              {accessibleLines.map((line) => {
                const count = lineCount(snapshot, line)
                const error = lineError(snapshot, line)
                const source = sourceForLine(snapshot, line)
                const detail = !source?.data && !source?.error
                  ? 'Memuat data…'
                  : error
                    ? 'Sumber data belum tersedia'
                    : `${countText(count)} rekening sesuai cakupan`
                return <Link className="coverage-row" key={line} to={`/collection/${line}`}>
                  <span className={`line-symbol line-${line}`}>{lineInfo[line].short}</span>
                  <span className="coverage-copy"><strong>{lineInfo[line].label}</strong><small>{detail}</small></span>
                  <ArrowRight size={15} />
                </Link>
              })}
              {accessibleLines.length === 0 && <p className="empty-note">Akun ini belum memiliki akses ke lini penagihan.</p>}
            </CardContent>
          </Card>

          <Card className="panel-card recent-panel">
            <CardHeader className="panel-heading compact-heading">
              <div><CardTitle>Aktivitas terbaru</CardTitle><CardDescription>Catatan kunjungan PH dari API</CardDescription></div>
            </CardHeader>
            <CardContent className="recent-activity-list">
              {recentActivities.map((activity) => (
                <Link key={activity.id} to={activity.href} className="recent-activity-row">
                  <span className="activity-timeline-dot" />
                  <span className="recent-activity-copy">
                    <strong>{activity.line} · {activity.title}</strong>
                    <small>{activity.debtor} · {activity.account} · {formatDateTimeWib(activity.createdAt)}</small>
                  </span>
                  <ArrowRight size={14} />
                </Link>
              ))}
              {visitsPending && recentActivities.length === 0 && <p className="empty-note">Memuat aktivitas…</p>}
              {!visitsPending && recentActivities.length === 0 && <p className="empty-note">
                {visitSources.length === 0
                  ? 'Akun ini belum memiliki akses rekap kunjungan.'
                  : activityErrors.length
                    ? 'Aktivitas belum dapat dimuat dari API.'
                    : 'Belum ada aktivitas pada periode ini.'}
              </p>}
              {!loading && recentActivities.length > 0 && activityErrors.length > 0 && <p className="empty-note">Sebagian sumber aktivitas belum tersedia.</p>}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  )
}

function StatCard({ label, value, detail, icon, tone }: { label: string; value: string; detail: string; icon: ReactNode; tone: string }) {
  return <Card className="stat-card"><CardContent className="stat-card-content"><div className={`stat-icon tone-${tone}`}>{icon}</div><span className="stat-label">{label}</span><strong className="stat-value">{value}</strong><span className="stat-detail">{detail}</span></CardContent></Card>
}
