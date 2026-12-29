import { useEffect, useMemo, useState, type CSSProperties } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, BadgeDollarSign, CalendarCheck2, CircleDot, HandCoins, ShieldAlert, UsersRound } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { appContext } from '@/lib/app-context'
import { lineInfo, lineOrder, type CollectionLine } from '@/lib/demo-data'
import { loadCollectionSegment, type CollectionSegment, type CollectionSegmentListResponse } from '@/lib/collection-segment-api'
import { loadPhList, type PhListResponse } from '@/lib/collection-ph-api'
import { loadPhVisitActionCatalog, loadPhVisits, type PhVisit, type PhVisitAction, type PhVisitListResponse } from '@/lib/collection-ph-visit-api'
import { loadCreditVisits, type CreditVisitListResponse } from '@/lib/collection-credit-visit-api'
import { CollectionFiltersPopover } from '@/components/collection-office-filter'
import { FilterMenuSelect } from '@/components/filter-menu-select'
import { closingDateForRange, defaultDashboardDateRange, type DashboardDateRange } from '@/components/dashboard-date-range'
import { VisitinDateRangeFilter } from '@/components/visitin-date-range-filter'
import { VisitinKpis, type VisitinKpiItem } from '@/components/visitin-kpis'
import { collectionNavigationLabels } from '@/components/collection-navigation'
import { handleTableArrowKey } from '@/lib/table-keyboard-navigation'
import { Bar, BarChart, CartesianGrid, Cell, ChartContainer, ChartTooltip, ChartTooltipContent, Pie, PieChart, XAxis, YAxis, type ChartConfig } from '@/components/ui/chart'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'

type SourceResult<T> = { data: T | null; error: string | null }
type DashboardSnapshot = {
  ph: SourceResult<PhListResponse>
  segments: Partial<Record<CollectionSegment, SourceResult<CollectionSegmentListResponse>>>
  phVisits: SourceResult<PhVisitListResponse>
  creditVisits: SourceResult<CreditVisitListResponse>
}

type KorwilDetail = {
  key: string; label: string; totalAccounts: number; visitedAccounts: number; visits: number
  success: number; obstacle: number; risk: number; actions: Record<string, number>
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
const emptyKorwils: Array<{ key: string; label: string; start: string; end: string }> = []
const detailChartConfig = {
  success: { label: 'Berhasil', color: 'var(--primary)' },
  obstacle: { label: 'Kendala', color: '#1d4ed8' },
  risk: { label: 'Kode FRD', color: '#b86708' },
} satisfies ChartConfig
const actionLabels: Record<string, string> = {
  ALM: 'Almarhum', PBD: 'Pasang badan', KSS: 'Kasus', BCN: 'Bencana', SKT: 'Sakit',
  JJA: 'Janji jual aset', JJJ: 'Janji jual jaminan', RES: 'Restruktur', HPR: 'Proses hukum',
  PTP: 'Janji bayar', PET: 'Pick up promise taken', PPK: 'Pembayaran diterima', LNS: 'Pelunasan',
  FRD: 'Fraud', ARA: 'Alamat salah sejak awal', CRA: 'Cerai', PHD: 'Pindah', RKS: 'Rumah kosong', SKP: 'Skip',
}
function formatRate(value: number) {
  const precision = value > 0 && value < 1 ? 2 : 1
  return `${value.toLocaleString('id-ID', { maximumFractionDigits: precision })}%`
}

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
      href: `/hapus-buku/${encodeURIComponent(account)}?${params.toString()}`,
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
        href: `/kredit/${line}/${encodeURIComponent(item.kode_kantor)}/${encodeURIComponent(item.no_rekening)}?${params.toString()}`,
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
      href: `/hapus-buku/${encodeURIComponent(visit.account)}/riwayat?${params.toString()}`,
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
      href: `/kredit/kunjungan/${encodeURIComponent(visit.id)}`,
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
  const canShowSummaryDetail = appContext?.menuAccess?.collectionSummaryDetail === true
  const [summaryDetail, setSummaryDetail] = useState<KorwilDetail[]>([])
  const [summaryDetailLoading, setSummaryDetailLoading] = useState(false)
  const [summaryDetailError, setSummaryDetailError] = useState<string | null>(null)
  const [actionNames, setActionNames] = useState<Record<string, string>>({})
  const [actionCatalog, setActionCatalog] = useState<PhVisitAction[]>([])
  const [showAllActionCodes, setShowAllActionCodes] = useState(false)
  const [activeDetailTab, setActiveDetailTab] = useState('all')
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
  const dashboardKorwils = snapshot?.ph.data?.korwils ?? emptyKorwils

  useEffect(() => {
    if (!canShowSummaryDetail || !canLoadPh || !canLoadPhVisits) {
      setSummaryDetail([])
      setSummaryDetailLoading(false)
      setSummaryDetailError(null)
      return
    }
    const controller = new AbortController()
    setSummaryDetailLoading(true)
    setSummaryDetailError(null)
    setSummaryDetail([])
    setActionNames({})
    setActionCatalog([])
    setShowAllActionCodes(false)
    const baseParams = new URLSearchParams({ created: closingDate, actual_date: actualDate, range_start: rangeStart, writeoff_year: 'all', lightweight: '1' })
    if (officeFilters.office !== 'all') baseParams.set('kode_kantor', officeFilters.office)
    if (officeFilters.picEmployee !== 'all') baseParams.set('pic_employee_id', officeFilters.picEmployee)
    const korwilOptions = dashboardKorwils.filter((item) => officeFilters.korwil === 'all' || item.key === officeFilters.korwil)
    const riskCodes = new Set(['FRD'])
    const successCodes = new Set(['PTP', 'PET', 'PPK', 'LNS'])

    async function loadKorwil(item: { key: string; label: string }): Promise<KorwilDetail> {
      const phParams = new URLSearchParams(baseParams)
      phParams.set('korwil', item.key)
      phParams.set('page', '1')
      phParams.set('per_page', '25')
      phParams.set('fast', '1')
      phParams.set('dashboard_detail', '1')
      const visitParams = new URLSearchParams(baseParams)
      visitParams.set('korwil', item.key)
      visitParams.set('page', '1')
      visitParams.set('per_page', '100')
      visitParams.set('dashboard_detail', '1')
      const [phResult, firstVisitPage] = await Promise.all([
        loadPhList(basePath, phParams, controller.signal),
        loadPhVisits(basePath, visitParams, controller.signal),
      ])
      const visits: PhVisit[] = [...firstVisitPage.items]
      for (let page = 2; page <= firstVisitPage.pagination.total_pages; page += 1) {
        const pageParams = new URLSearchParams(visitParams)
        pageParams.set('page', String(page))
        const result = await loadPhVisits(basePath, pageParams, controller.signal)
        visits.push(...result.items)
      }
      const row: KorwilDetail = {
        key: item.key, label: item.label,
        totalAccounts: Number(phResult.summary.total_accounts || 0),
        visitedAccounts: Number(firstVisitPage.summary.debtor_count || 0),
        visits: Number(firstVisitPage.summary.visit_count || 0),
        success: 0, obstacle: 0, risk: 0, actions: {},
      }
      for (const visit of visits) {
        const actionCode = visit.actionCode.toUpperCase()
        row.actions[actionCode] = (row.actions[actionCode] || 0) + 1
        if (riskCodes.has(actionCode)) row.risk += 1
        else if (successCodes.has(actionCode)) row.success += 1
        else row.obstacle += 1
      }
      return row
    }

    void loadPhVisitActionCatalog(basePath, controller.signal, false, undefined, true).then((catalog) => {
      const names: Record<string, string> = {}
      for (const action of catalog.items) {
        const code = action.kode_tindakan.toUpperCase()
        names[code] = action.nama_tindakan
      }
      if (!controller.signal.aborted) {
        setActionNames(names)
        setActionCatalog(catalog.items)
      }
    }).catch(() => undefined).then(() => Promise.all(korwilOptions.map(loadKorwil))).then((rows) => {
      if (!controller.signal.aborted) setSummaryDetail(rows.sort((a, b) => a.label.localeCompare(b.label, 'id')))
    }).catch((error: unknown) => {
      if (!controller.signal.aborted) setSummaryDetailError(error instanceof Error ? error.message : 'Detail ringkasan gagal dimuat.')
    }).finally(() => {
      if (!controller.signal.aborted) setSummaryDetailLoading(false)
    })
    return () => controller.abort()
  }, [actualDate, basePath, canLoadPh, canLoadPhVisits, canShowSummaryDetail, closingDate, dashboardKorwils, officeFilters, rangeStart])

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
  const dashboardEmployees = snapshot?.ph.data?.pic_employees || []
  const catalogOrder = new Map(actionCatalog.map((action, index) => [action.kode_tindakan.toUpperCase(), index]))
  const allActionCodes = [...new Set([...actionCatalog.map((action) => action.kode_tindakan.toUpperCase()), ...summaryDetail.flatMap((row) => Object.keys(row.actions).map((code) => code.toUpperCase()))])]
    .sort((a, b) => (catalogOrder.get(a) ?? Number.MAX_SAFE_INTEGER) - (catalogOrder.get(b) ?? Number.MAX_SAFE_INTEGER) || a.localeCompare(b))
  const visibleActionCodes = showAllActionCodes ? allActionCodes : allActionCodes.slice(0, 8)
  const successRateKorwils = summaryDetail.filter((row) => row.visits > 0)
  return (
    <div className="page-stack dashboard-ph-page">
      <div className="dashboard-filter-toolbar">
        <div className="dashboard-title-copy">
          <h1 className="dashboard-page-title">{collectionNavigationLabels.dashboard}</h1>
          <p className="dashboard-page-description">Pantau saldo PH, amount collect, dan kunjungan sesuai cakupan Anda.</p>
        </div>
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

      {canShowSummaryDetail && <section className="dashboard-detail-section" aria-labelledby="dashboard-detail-title">
        <div className="dashboard-detail-heading">
          <div><h2 id="dashboard-detail-title">Detail Ringkasan Hapus Buku</h2><p>Ringkasan kunjungan menurut wilayah · {periodDescription}</p></div>
          {summaryDetailLoading && <span className="dashboard-detail-state">Memuat seluruh hasil kunjungan…</span>}
        </div>
        {summaryDetailError && <Card className="panel-card dashboard-detail-message"><CardContent>Detail tidak dapat dimuat: {summaryDetailError}</CardContent></Card>}
        {!summaryDetailLoading && !summaryDetailError && summaryDetail.length === 0 && <Card className="panel-card dashboard-detail-message"><CardContent>Tidak ada data Korwil pada filter ini.</CardContent></Card>}
        {summaryDetail.length > 0 && <>
          <section className="visitin-kpis dashboard-detail-kpis" aria-label="KPI detail kunjungan" style={{ '--visitin-kpi-columns': 4 } as CSSProperties}>
            {(() => {
              const totals = summaryDetail.reduce((sum, row) => ({ accounts: sum.accounts + row.totalAccounts, visited: sum.visited + row.visitedAccounts, visits: sum.visits + row.visits, success: sum.success + row.success }), { accounts: 0, visited: 0, visits: 0, success: 0 })
              const cards = [
                ['Rekening PH', totals.accounts, 'Dalam cakupan filter'],
                ['Rekening dikunjungi', totals.visited, 'Rekening unik'],
                ['Tingkat kunjungan', totals.accounts ? formatRate(totals.visited / totals.accounts * 100) : '—', 'Rekening dikunjungi ÷ rekening PH'],
                ['Sukses rate', totals.visits ? formatRate(totals.success / totals.visits * 100) : '—', 'Janji bayar, pembayaran, pelunasan ÷ kunjungan'],
              ] as const
              return cards.map(([label, value, caption]) => <div className="visitin-kpi" key={label}><span className="visitin-kpi-copy"><span className="visitin-kpi-heading"><small>{label}</small></span><span className="visitin-kpi-value-row"><strong>{typeof value === 'number' ? countText(value) : value}</strong></span><small className="visitin-kpi-description">{caption}</small></span></div>)
            })()}
          </section>
          <Tabs value={officeFilters.korwil !== 'all' && summaryDetail.length === 1 ? `korwil-${summaryDetail[0].key}` : summaryDetail.some((row) => `korwil-${row.key}` === activeDetailTab) ? activeDetailTab : 'all'} onValueChange={setActiveDetailTab} className="dashboard-korwil-tabs">
            <TabsList variant="line" className="dashboard-korwil-tabs-list" aria-label="Pilih ringkasan seluruh Korwil atau satu Korwil">
              {officeFilters.korwil === 'all' && <TabsTrigger value="all">Semua Korwil</TabsTrigger>}
              {summaryDetail.map((row) => <TabsTrigger key={row.key} value={`korwil-${row.key}`}>{row.label}</TabsTrigger>)}
            </TabsList>
            <TabsContent value="all" className="dashboard-korwil-tabs-content">
          <div className="dashboard-detail-grid">
            <Card className="panel-card dashboard-detail-card"><CardHeader className="panel-heading"><div><CardTitle>Tingkat kunjungan per Korwil</CardTitle><CardDescription>Rekening dikunjungi dibanding total rekening PH.</CardDescription></div></CardHeader><CardContent className="dashboard-visit-radials">
              {summaryDetail.map((row) => {
                const rate = row.totalAccounts ? Math.min(100, row.visitedAccounts / row.totalAccounts * 100) : 0
                const visibleRate = rate > 0 ? Math.max(rate, 1) : 0
                return <div className="dashboard-visit-radial" key={row.key}><ChartContainer config={{ rate: { label: 'Tingkat kunjungan', color: 'var(--primary)' }, rest: { label: 'Belum dikunjungi', color: '#dbeafe' } }} className="dashboard-radial-chart"><PieChart><Pie data={[{ name: 'rate', value: visibleRate }, { name: 'rest', value: 100 - visibleRate }]} dataKey="value" nameKey="name" innerRadius={27} outerRadius={35} startAngle={90} endAngle={-270} stroke="none">{[0, 1].map((index) => <Cell key={index} fill={index === 0 ? 'var(--primary)' : '#dbeafe'} />)}</Pie></PieChart></ChartContainer><div><strong>{row.label}</strong><b>{formatRate(rate)}</b><small>{countText(row.visitedAccounts)} dari {countText(row.totalAccounts)} rekening</small></div></div>
              })}
            </CardContent></Card>
            <Card className="panel-card dashboard-detail-card"><CardHeader className="panel-heading"><div><CardTitle>Sukses rate per Korwil</CardTitle><CardDescription>Kode janji bayar, pembayaran, dan pelunasan dibanding total kunjungan.</CardDescription></div></CardHeader><CardContent>{successRateKorwils.length > 0 ? <div className="dashboard-success-chart"><ChartContainer config={{ successRate: { label: 'Sukses rate', color: 'var(--primary)' } }} className="dashboard-visit-chart"><BarChart data={successRateKorwils.map((row) => ({ korwil: row.label, successRate: row.success / row.visits * 100 }))} layout="vertical" margin={{ left: 4, right: 12, top: 2, bottom: 2 }}><CartesianGrid horizontal={false} strokeDasharray="3 3" /><XAxis type="number" domain={[0, 100]} tickFormatter={(v) => `${v}%`} axisLine={false} tickLine={false} /><YAxis dataKey="korwil" type="category" width={112} axisLine={false} tickLine={false} /><ChartTooltip content={(props) => <ChartTooltipContent {...props} formatter={(value) => `${Number(value).toLocaleString('id-ID', { maximumFractionDigits: 1 })}%`} />} /><Bar dataKey="successRate" radius={[0, 6, 6, 0]} fill="var(--color-successRate)" barSize={34} /></BarChart></ChartContainer></div> : <p className="dashboard-detail-state">Belum ada kunjungan pada filter ini.</p>}</CardContent></Card>
          </div>
          <Card className="panel-card dashboard-detail-card dashboard-outcome-card"><CardHeader className="panel-heading"><div><CardTitle>Hasil kunjungan per Korwil</CardTitle><CardDescription>Berhasil: PTP/PET/PPK/LNS · kode FRD · kode lain masuk kendala.</CardDescription></div></CardHeader><CardContent>
            <div className="dashboard-success-chart"><ChartContainer config={detailChartConfig} className="dashboard-visit-chart"><BarChart data={summaryDetail.map((row) => ({ korwil: row.label, success: row.success, obstacle: row.obstacle, risk: row.risk }))} layout="vertical" stackOffset="none" margin={{ left: 4, right: 12, top: 2, bottom: 2 }}><CartesianGrid horizontal={false} strokeDasharray="3 3" /><XAxis type="number" axisLine={false} tickLine={false} /><YAxis dataKey="korwil" type="category" width={112} axisLine={false} tickLine={false} /><ChartTooltip content={(props) => <ChartTooltipContent {...props} />} /><Bar dataKey="success" stackId="outcome" fill="var(--color-success)" /><Bar dataKey="obstacle" stackId="outcome" fill="var(--color-obstacle)" /><Bar dataKey="risk" stackId="outcome" fill="var(--color-risk)" radius={[0, 5, 5, 0]} /></BarChart></ChartContainer></div>
            <div className="table-keyboard-scroll dashboard-detail-table-wrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset" role="region" aria-label="Tabel hasil kunjungan per korwil. Gunakan tombol panah untuk menggeser isi tabel." tabIndex={0} onKeyDown={handleTableArrowKey}><table className="dashboard-detail-table"><thead><tr><th>Hasil tindakan</th>{summaryDetail.map((row) => <th key={row.key}>{row.label}</th>)}<th>Total</th></tr></thead><tbody>{visibleActionCodes.map((code) => { const total = summaryDetail.reduce((sum, row) => sum + (row.actions[code] || 0), 0); return <tr key={code}><th>{actionNames[code] || actionLabels[code] || code} <small>({code})</small></th>{summaryDetail.map((row) => <td key={row.key}>{countText(row.actions[code] || 0)}</td>)}<td>{countText(total)}</td></tr> })}<tr className="dashboard-detail-total"><th>Total kunjungan</th>{summaryDetail.map((row) => <td key={row.key}>{countText(row.visits)}</td>)}<td>{countText(summaryDetail.reduce((sum, row) => sum + row.visits, 0))}</td></tr></tbody></table></div>
            {allActionCodes.length > 8 && <div className="dashboard-action-code-toggle"><Button type="button" variant="ghost" size="sm" onClick={() => setShowAllActionCodes((current) => !current)}>{showAllActionCodes ? 'Sembunyikan kode lainnya' : `Tampilkan ${allActionCodes.length - 8} kode lainnya`}</Button></div>}
            <p className="dashboard-detail-footnote">Kode FRD dihitung terpisah; kode tindakan lain tetap tampil per kode.</p>
          </CardContent></Card>
            </TabsContent>
            {summaryDetail.map((row) => {
              const visitRate = row.totalAccounts ? row.visitedAccounts / row.totalAccounts * 100 : 0
              const visibleVisitRate = visitRate > 0 ? Math.max(visitRate, 1) : 0
              const successRate = row.visits ? row.success / row.visits * 100 : 0
              return <TabsContent key={row.key} value={`korwil-${row.key}`} className="dashboard-korwil-tabs-content">
                <div className="dashboard-detail-grid dashboard-korwil-focus-grid">
                  <Card className="panel-card dashboard-detail-card"><CardHeader className="panel-heading"><div><CardTitle>{row.label}</CardTitle><CardDescription>Rekening PH dan hasil kunjungan pada periode terpilih.</CardDescription></div></CardHeader><CardContent>
                    <div className="dashboard-korwil-focus-summary"><div className="dashboard-visit-radial"><ChartContainer config={{ rate: { label: 'Tingkat kunjungan', color: 'var(--primary)' }, rest: { label: 'Belum dikunjungi', color: '#dbeafe' } }} className="dashboard-radial-chart"><PieChart><Pie data={[{ name: 'rate', value: visibleVisitRate }, { name: 'rest', value: 100 - visibleVisitRate }]} dataKey="value" nameKey="name" innerRadius={27} outerRadius={35} startAngle={90} endAngle={-270} stroke="none">{[0, 1].map((index) => <Cell key={index} fill={index === 0 ? 'var(--primary)' : '#dbeafe'} />)}</Pie></PieChart></ChartContainer><div><strong>Tingkat kunjungan</strong><b>{formatRate(visitRate)}</b><small>{countText(row.visitedAccounts)} dari {countText(row.totalAccounts)} rekening</small></div></div>
                      <div className="dashboard-korwil-focus-metrics"><div><span>Rekening PH</span><strong>{countText(row.totalAccounts)}</strong></div><div><span>Rekening dikunjungi</span><strong>{countText(row.visitedAccounts)}</strong></div><div><span>Total kunjungan</span><strong>{countText(row.visits)}</strong></div><div><span>Sukses rate</span><strong>{formatRate(successRate)}</strong></div></div>
                    </div>
                  </CardContent></Card>
                  <Card className="panel-card dashboard-detail-card"><CardHeader className="panel-heading"><div><CardTitle>Komposisi hasil kunjungan</CardTitle><CardDescription>Berhasil PTP/PET/PPK/LNS · kode FRD · kode lain kendala.</CardDescription></div></CardHeader><CardContent><div className="dashboard-success-chart"><ChartContainer config={detailChartConfig} className="dashboard-visit-chart"><BarChart data={[{ korwil: row.label, success: row.success, obstacle: row.obstacle, risk: row.risk }]} layout="vertical" stackOffset="none" margin={{ left: 4, right: 12, top: 12, bottom: 12 }}><CartesianGrid horizontal={false} strokeDasharray="3 3" /><XAxis type="number" axisLine={false} tickLine={false} /><YAxis dataKey="korwil" type="category" width={112} axisLine={false} tickLine={false} /><ChartTooltip content={(props) => <ChartTooltipContent {...props} />} /><Bar dataKey="success" stackId="outcome" fill="var(--color-success)" /><Bar dataKey="obstacle" stackId="outcome" fill="var(--color-obstacle)" /><Bar dataKey="risk" stackId="outcome" fill="var(--color-risk)" radius={[0, 5, 5, 0]} /></BarChart></ChartContainer></div></CardContent></Card>
                </div>
                <Card className="panel-card dashboard-detail-card"><CardHeader className="panel-heading"><div><CardTitle>{`Rincian tindakan · ${row.label}`}</CardTitle><CardDescription>Jumlah per kode tindakan pada filter aktif.</CardDescription></div></CardHeader><CardContent><div className="table-keyboard-scroll dashboard-detail-table-wrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset" role="region" aria-label={`Tabel rincian tindakan ${row.label}. Gunakan tombol panah untuk menggeser isi tabel.`} tabIndex={0} onKeyDown={handleTableArrowKey}><table className="dashboard-detail-table dashboard-korwil-focus-table"><thead><tr><th>Hasil tindakan</th><th>{row.label}</th></tr></thead><tbody>{visibleActionCodes.map((code) => <tr key={code}><th>{actionNames[code] || actionLabels[code] || code} <small>({code})</small></th><td>{countText(row.actions[code] || 0)}</td></tr>)}<tr className="dashboard-detail-total"><th>Total kunjungan</th><td>{countText(row.visits)}</td></tr></tbody></table></div>{allActionCodes.length > 8 && <div className="dashboard-action-code-toggle"><Button type="button" variant="ghost" size="sm" onClick={() => setShowAllActionCodes((current) => !current)}>{showAllActionCodes ? 'Sembunyikan kode lainnya' : `Tampilkan ${allActionCodes.length - 8} kode lainnya`}</Button></div>}</CardContent></Card>
              </TabsContent>
            })}
          </Tabs>
        </>}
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
            <Button asChild variant="ghost" size="sm"><Link to={`/kredit/${dashboardLine}`}>Lihat daftar <ArrowRight size={14} /></Link></Button>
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
                return <Link className="coverage-row" key={line} to={`/kredit/${line}`}>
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
