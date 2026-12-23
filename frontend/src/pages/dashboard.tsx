import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, BadgeDollarSign, CalendarCheck2, CircleDot, HandCoins, ShieldAlert, UsersRound } from 'lucide-react'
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
import { FilterMenuSelect } from '@/components/filter-menu-select'
import { closingDateForRange, defaultDashboardDateRange, type DashboardDateRange } from '@/components/dashboard-date-range'
import { VisitinDateRangeFilter } from '@/components/visitin-date-range-filter'
import { VisitinKpis, type VisitinKpiItem } from '@/components/visitin-kpis'
import { collectionNavigationLabels } from '@/components/collection-navigation'
import { Bar, BarChart, CartesianGrid, ChartContainer, ChartTooltip, ChartTooltipContent, XAxis, YAxis, type ChartConfig } from '@/components/ui/chart'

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
const outcomeChartConfig = {
  success: { label: 'Berhasil', color: '#0a8175' },
  obstacle: { label: 'Kendala', color: '#8e9aa8' },
  risk: { label: 'Indikasi topengan/fiktif/fraud', color: '#b86708' },
} satisfies ChartConfig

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
  const closingDate = useMemo(() => closingDateForRange(rangeStart), [rangeStart])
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
      page: '1', per_page: '25', created: closingDate, actual_date: actualDate, range_start: rangeStart, writeoff_year: 'all', lightweight: '1', include_office_summary: '1',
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
    if (appContext?.menuAccess?.collectionSummaryDetail === true) phVisitParams.set('include_dashboard_detail', '1')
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
  const accountsPending = portfolioLinesForUniqueCount.some((line) => {
    const source = sourceForLine(snapshot, line)
    return !source?.data && !source?.error
  })

  const phBalance = numberValue(snapshot?.ph.data?.summary.total_saldo_ph)
  const phBalancePending = canLoadPh && !snapshot?.ph.data && !snapshot?.ph.error
  const phAmountCallAvailable = snapshot?.ph.data?.amount_call.available === true
  const phAmountCall = numberValue(snapshot?.ph.data?.summary.total_amount_call)
  const amountLoading = loading || amountRefreshPending

  const visitSources: Array<SourceResult<PhVisitListResponse> | SourceResult<CreditVisitListResponse>> = []
  if (canLoadPhVisits) visitSources.push(snapshot?.phVisits || emptySource<PhVisitListResponse>())
  if (canLoadCreditVisits) visitSources.push(snapshot?.creditVisits || emptySource<CreditVisitListResponse>())
  const visitsPending = visitSources.some((source) => !source.data && !source.error)
  const phVisitsPending = canLoadPhVisits && !snapshot?.phVisits.data && !snapshot?.phVisits.error
  const periodDescription = `${formatDate(rangeStart)} – ${formatDate(actualDate)}`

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
  const showSummaryDetail = appContext?.menuAccess?.collectionSummaryDetail === true
  const officeSummary = snapshot?.ph.data?.office_items || []
  const officeVisitRows = snapshot?.phVisits.data?.visit_detail_by_office || []
  const visitDetailByOffice = officeSummary.map((office) => {
    const actions = officeVisitRows.filter((row) => row.kode_kantor === office.kode_kantor)
    const success = actions.filter((row) => row.status_kunjungan === 'contacted').reduce((sum, row) => sum + row.jumlah, 0)
    const risk = actions.filter((row) => /topeng|fiktif|fraud/i.test(`${row.kode_tindakan} ${row.nama_tindakan}`)).reduce((sum, row) => sum + row.jumlah, 0)
    const obstacle = actions.filter((row) => row.status_kunjungan === 'non_contacted' && !/topeng|fiktif|fraud/i.test(`${row.kode_tindakan} ${row.nama_tindakan}`)).reduce((sum, row) => sum + row.jumlah, 0)
    const visits = actions.reduce((sum, row) => sum + row.jumlah, 0)
    return { ...office, actions, success, obstacle, risk, visits, visitRate: office.nominative_count ? (office.visit_count / office.nominative_count) * 100 : 0, successRate: visits ? (success / visits) * 100 : 0 }
  }).sort((a, b) => b.visitRate - a.visitRate)
  const allActions = [...new Map(officeVisitRows.map((row) => [row.kode_tindakan, row])).values()]
  const detailTotals = officeVisitRows.reduce((totals, row) => {
    totals[row.kode_tindakan] = (totals[row.kode_tindakan] || 0) + row.jumlah
    return totals
  }, {} as Record<string, number>)
  const outcomeChartData = visitDetailByOffice.map((office) => ({
    branch: office.nama_kantor || `Kc. ${office.kode_kantor}`,
    success: office.success,
    obstacle: office.obstacle,
    risk: office.risk,
  }))
  return (
    <div className="page-stack dashboard-ph-page">
      <div className="dashboard-filter-toolbar">
        <h1 className="dashboard-page-title">{collectionNavigationLabels.dashboard}</h1>
      </div>
      <div className="dashboard-date-filter-bar">
        <VisitinDateRangeFilter
          value={{ preset: dateRange.preset, from: dateRange.start, to: dateRange.end }}
          showAllDates={false}
          customMeta={(from) => `Closing ${(closingDateForRange(from || dateRange.start)).split('-').reverse().join('/')}`}
          onChange={(range) => { if (range) setDateRange({ preset: range.preset, start: range.from, end: range.to }) }}
        />
        <CollectionFiltersPopover
          offices={dashboardOffices}
          korwils={dashboardKorwils}
          korwilValue={officeFilters.korwil}
          officeValue={officeFilters.office}
          standardTrigger
          additionalActiveCount={Number(officeFilters.picEmployee !== 'all')}
          filterItems={[{
            id: 'pic',
            label: 'Petugas PIC',
            active: officeFilters.picEmployee !== 'all',
            content: <FilterMenuSelect
              inline
              ariaLabel="Filter petugas PIC"
              value={officeFilters.picEmployee}
              onValueChange={(picEmployee) => setOfficeFilters((current) => ({ ...current, picEmployee }))}
              options={[
                { value: 'all', label: 'Semua petugas' },
                ...dashboardEmployees.map((employee) => ({ value: employee.employee_id, label: `${employee.employee_name} · ${employee.assigned_count}` })),
              ]}
            />,
          }]}
          onKorwilChange={(korwil) => setOfficeFilters((current) => ({ ...current, korwil, office: 'all', picEmployee: 'all' }))}
          onOfficeChange={(office) => setOfficeFilters((current) => ({ ...current, office, picEmployee: 'all' }))}
          onResetAdditional={() => {
            setOfficeFilters((current) => ({ ...current, picEmployee: 'all' }))
          }}
        />
      </div>
      <VisitinKpis
        items={[
          { id: 'portfolio-balance', label: 'Saldo PH', value: phBalancePending ? '…' : moneyText(phBalance), valueSize: 'compact', description: `${countText(snapshot?.ph.data?.summary.total_accounts)} rekening dalam cakupan · Snapshot ${formatDate(closingDate)}`, icon: <BadgeDollarSign />, accent: 'blue' },
          { id: 'amount-collect', label: 'Amount Collect', value: phAmountCallAvailable ? moneyText(phAmountCall) : amountLoading ? '…' : '—', valueSize: 'compact', description: `${periodDescription} · Estimasi reward ${phAmountCallAvailable ? moneyText(snapshot?.ph.data?.summary.total_estimated_reward) : amountLoading ? 'menghitung…' : 'belum tersedia'}`, icon: <HandCoins />, accent: 'green' },
          { id: 'ph-visits', label: 'Kunjungan PH', value: !canLoadPhVisits ? '—' : phVisitsPending ? '…' : countText(snapshot?.phVisits.data?.summary.visit_count), description: !canLoadPhVisits ? 'Tidak ada akses kunjungan PH' : snapshot?.phVisits.error ? 'Data kunjungan belum tersedia' : periodDescription, icon: <CalendarCheck2 />, accent: 'violet' },
          { id: 'visited-debtors', label: 'Debitur dikunjungi', value: !canLoadPhVisits ? '—' : phVisitsPending ? '…' : countText(snapshot?.phVisits.data?.summary.debtor_count), description: !canLoadPhVisits ? 'Tidak ada akses kunjungan PH' : snapshot?.phVisits.error ? 'Data kunjungan belum tersedia' : periodDescription, icon: <UsersRound />, accent: 'teal' },
        ] satisfies VisitinKpiItem[]}
        ariaLabel="Ringkasan dashboard PH"
        columns={4}
      />

      {showSummaryDetail && <section className="dashboard-detail-section">
        <div className="dashboard-detail-heading"><div><span className="dashboard-detail-eyebrow">ANALISIS KINERJA</span><h2>Ringkasan kunjungan</h2><p>Performa per cabang untuk {periodDescription}</p></div></div>
        <div className="dashboard-detail-kpis">
          <Card className="panel-card"><CardContent><span>Rekening hapus buku</span><strong>{countText(snapshot?.ph.data?.summary.total_accounts)}</strong><small>Dalam cakupan filter</small></CardContent></Card>
          <Card className="panel-card"><CardContent><span>Rekening dikunjungi</span><strong>{countText(snapshot?.ph.data?.summary.visited_accounts)}</strong><small>Unik pada periode ini</small></CardContent></Card>
          <Card className="panel-card"><CardContent><span>Tingkat kunjungan</span><strong>{snapshot?.ph.data?.summary.total_accounts ? `${((Number(snapshot.ph.data.summary.visited_accounts || 0) / snapshot.ph.data.summary.total_accounts) * 100).toLocaleString('id-ID', { maximumFractionDigits: 1 })}%` : '—'}</strong><small>Rekening dikunjungi ÷ rekening PH</small></CardContent></Card>
          <Card className="panel-card"><CardContent><span>Sukses rate</span><strong>{snapshot?.phVisits.data?.summary.visit_count ? `${((officeVisitRows.filter((row) => row.status_kunjungan === 'contacted').reduce((sum, row) => sum + row.jumlah, 0) / snapshot.phVisits.data.summary.visit_count) * 100).toLocaleString('id-ID', { maximumFractionDigits: 1 })}%` : '—'}</strong><small>Kunjungan berhasil ÷ total kunjungan</small></CardContent></Card>
        </div>
        <div className="dashboard-detail-grid">
          <Card className="panel-card dashboard-detail-card"><CardHeader className="panel-heading"><div><CardTitle>Tingkat kunjungan per cabang</CardTitle><CardDescription>Rekening yang dikunjungi dibanding seluruh rekening PH.</CardDescription></div></CardHeader><CardContent className="dashboard-branch-list">
            {visitDetailByOffice.map((office) => <div className="dashboard-branch-rate" key={office.kode_kantor}><div className="dashboard-branch-rate-copy"><strong>{office.nama_kantor || `Kc. ${office.kode_kantor}`}</strong><span>{countText(office.visit_count)} / {countText(office.nominative_count)}</span></div><div className="dashboard-branch-meter"><span style={{ width: `${Math.min(office.visitRate, 100)}%` }} /></div><b>{office.visitRate.toLocaleString('id-ID', { maximumFractionDigits: 1 })}%</b></div>)}
            {!visitDetailByOffice.length && <p className="empty-note">Data cabang belum tersedia untuk filter ini.</p>}
          </CardContent></Card>
          <Card className="panel-card dashboard-detail-card"><CardHeader className="panel-heading"><div><CardTitle>Sukses rate per cabang</CardTitle><CardDescription>Kunjungan berhasil dibanding seluruh kunjungan.</CardDescription></div></CardHeader><CardContent className="dashboard-success-list">
            {[...visitDetailByOffice].sort((a, b) => b.successRate - a.successRate).map((office) => <div className="dashboard-success-row" key={office.kode_kantor}><div><strong>{office.nama_kantor || `Kc. ${office.kode_kantor}`}</strong><small>{countText(office.success)} dari {countText(office.visits)} kunjungan</small></div><b>{office.successRate.toLocaleString('id-ID', { maximumFractionDigits: 1 })}%</b></div>)}
          </CardContent></Card>
        </div>
        <Card className="panel-card dashboard-detail-card dashboard-outcome-card"><CardHeader className="panel-heading"><div><CardTitle>Hasil kunjungan</CardTitle><CardDescription>Komposisi hasil kunjungan pada setiap cabang.</CardDescription></div></CardHeader><CardContent>
          <div className="dashboard-outcome-chart" style={{ height: `${Math.max(220, outcomeChartData.length * 38)}px` }}><ChartContainer config={outcomeChartConfig} className="dashboard-visit-chart"><BarChart data={outcomeChartData} layout="vertical" margin={{ left: 4, right: 14, top: 4, bottom: 4 }}>
            <CartesianGrid horizontal={false} strokeDasharray="3 3" />
            <XAxis type="number" axisLine={false} tickLine={false} tick={{ fontSize: 11 }} />
            <YAxis dataKey="branch" type="category" width={130} axisLine={false} tickLine={false} tick={{ fontSize: 11 }} />
            <ChartTooltip cursor={{ fill: 'var(--muted)', opacity: 0.55 }} content={(props) => <ChartTooltipContent {...props} />} />
            <Bar dataKey="success" stackId="a" fill="var(--color-success)" radius={[4, 0, 0, 4]} />
            <Bar dataKey="obstacle" stackId="a" fill="var(--color-obstacle)" />
            <Bar dataKey="risk" stackId="a" fill="var(--color-risk)" radius={[0, 4, 4, 0]} />
          </BarChart></ChartContainer></div>
          <div className="dashboard-outcome-legend"><span><i className="outcome-success" /> Berhasil</span><span><i className="outcome-obstacle" /> Kendala</span><span><i className="outcome-risk" /> Indikasi topengan, fiktif, fraud</span></div>
          <div className="dashboard-outcome-table-wrap"><table className="dashboard-outcome-table"><thead><tr><th>Hasil kunjungan</th>{visitDetailByOffice.map((office) => <th key={office.kode_kantor}>{office.nama_kantor}</th>)}<th>Total</th></tr></thead><tbody>{allActions.map((action) => <tr key={action.kode_tindakan}><th>{action.nama_tindakan || action.kode_tindakan}</th>{visitDetailByOffice.map((office) => <td key={office.kode_kantor}>{countText(office.actions.find((row) => row.kode_tindakan === action.kode_tindakan)?.jumlah || 0)}</td>)}<td><strong>{countText(detailTotals[action.kode_tindakan])}</strong></td></tr>)}</tbody></table></div>
        </CardContent></Card>
      </section>}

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
