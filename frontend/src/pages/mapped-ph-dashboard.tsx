import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, BadgeDollarSign, CalendarCheck2, CalendarClock, HandCoins, RefreshCw, UsersRound } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { appContext } from '@/lib/app-context'
import { formatPhCurrency, formatPhDate, loadPhList, type PhListResponse } from '@/lib/collection-ph-api'
import { closingDateForRange, defaultDashboardDateRange, type DashboardDateRange } from '@/components/dashboard-date-range'
import { VisitinDateRangeFilter } from '@/components/visitin-date-range-filter'
import { VisitinKpis } from '@/components/visitin-kpis'
import { collectionNavigationLabels } from '@/components/collection-navigation'
import { loadPhVisitSummary, type PhVisitSummaryResponse } from '@/lib/collection-ph-visit-api'

type DashboardData = { accounts: PhListResponse; promiseTargets: PhListResponse; visits: PhVisitSummaryResponse | null }

function todayWib() {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date()).map(({ type, value }) => [type, value])) as Record<string, string>
  return `${parts.year}-${parts.month}-${parts.day}`
}

function dateDistance(date: string, today: string) {
  const due = Date.parse(`${date}T00:00:00Z`)
  const current = Date.parse(`${today}T00:00:00Z`)
  return Number.isFinite(due) && Number.isFinite(current) ? Math.round((due - current) / 86_400_000) : null
}

function promiseTiming(date: string, today: string) {
  const distance = dateDistance(date, today)
  if (distance === null) return 'Tanggal tidak tersedia'
  if (distance < 0) return `Lewat ${new Intl.NumberFormat('id-ID').format(Math.abs(distance))} hari`
  if (distance === 0) return 'Hari ini'
  return `Dalam ${new Intl.NumberFormat('id-ID').format(distance)} hari`
}

function accountPath(account: string, closingDate: string, actualDate: string, rangeStart: string) {
  const params = new URLSearchParams({ created: closingDate, actual_date: actualDate, range_start: rangeStart })
  return `/hapus-buku/account-handle/ph/${encodeURIComponent(account)}?${params.toString()}`
}

function visitPath(account: string, closingDate: string, actualDate: string, rangeStart: string) {
  const params = new URLSearchParams({ created: closingDate, actual_date: actualDate, range_start: rangeStart })
  return `/hapus-buku/account-handle/ph/${encodeURIComponent(account)}/kunjungan/new?${params.toString()}`
}

export function MappedPhDashboardPage() {
  const basePath = (appContext?.basePath || '').replace(/\/$/, '')
  const [dateRange, setDateRange] = useState<DashboardDateRange>(defaultDashboardDateRange)
  const rangeStart = dateRange.start
  const actualDate = dateRange.end
  const closingDate = useMemo(() => closingDateForRange(rangeStart), [rangeStart])
  const today = useMemo(todayWib, [])
  const canLoadVisits = appContext?.menuAccess?.phVisits !== false
  const [data, setData] = useState<DashboardData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reload, setReload] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    const accountParams = new URLSearchParams({
      created: closingDate,
      actual_date: actualDate,
      range_start: rangeStart,
      page: '1',
      per_page: '25',
    })
    const promiseParams = new URLSearchParams({
      created: closingDate,
      actual_date: actualDate,
      range_start: rangeStart,
      lightweight: '1',
      promise_targets: '1',
      page: '1',
      per_page: '100',
    })
    const visitParams = new URLSearchParams({
      created: closingDate,
      actual_date: actualDate,
      range_start: rangeStart,
      lightweight: '1',
    })

    setLoading(true)
    setError('')
    Promise.all([
      loadPhList(basePath, accountParams, controller.signal, true),
      loadPhList(basePath, promiseParams, controller.signal, true),
      canLoadVisits ? loadPhVisitSummary(basePath, visitParams, controller.signal).catch(() => null) : Promise.resolve(null),
    ]).then(([accounts, promiseTargets, visits]) => {
      if (controller.signal.aborted) return
      setData({ accounts, promiseTargets, visits })
    }).catch((reason: unknown) => {
      if (reason instanceof DOMException && reason.name === 'AbortError') return
      setError(reason instanceof Error ? reason.message : 'Ringkasan kelolaan gagal dimuat.')
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false)
    })

    return () => controller.abort()
  }, [actualDate, basePath, canLoadVisits, closingDate, rangeStart, reload])

  const summary = data?.accounts.summary
  const amountCallAvailable = data?.accounts.amount_call.available === true
  const balanceAvailable = data?.accounts.balance_amount_call?.available ?? amountCallAvailable
  const targets = (data?.promiseTargets.items || []).filter((item) => item.last_promise_at && item.last_promise_code).slice(0, 8)

  return (
    <div className="page-stack mapped-ph-dashboard">
      <div className="dashboard-title-copy">
        <h1 className="dashboard-page-title">{collectionNavigationLabels.dashboard}</h1>
        <p className="dashboard-page-description">Pantau saldo PH dan aktivitas rekening yang dikelola Anda.</p>
      </div>
      <div className="dashboard-date-filter-bar">
        <VisitinDateRangeFilter
          value={{ preset: dateRange.preset, from: dateRange.start, to: dateRange.end }}
          showAllDates={false}
          customMeta={(from) => `Closing ${(closingDateForRange(from || dateRange.start)).split('-').reverse().join('/')}`}
          onChange={(range) => { if (range) setDateRange({ preset: range.preset, start: range.from, end: range.to }) }}
        />
      </div>
      <VisitinKpis
        items={[
          { id: 'managed-balance', label: 'Saldo PH', value: balanceAvailable ? formatPhCurrency(summary?.total_saldo_ph ?? null) : loading ? '…' : '—', valueSize: 'compact', description: `${summary ? new Intl.NumberFormat('id-ID').format(summary.total_accounts) : loading ? '…' : '—'} rekening dalam cakupan · Snapshot ${formatPhDate(closingDate)}`, icon: <BadgeDollarSign />, accent: 'blue' },
          { id: 'managed-amount-collect', label: 'Amount Collect', value: amountCallAvailable ? formatPhCurrency(summary?.total_amount_call ?? null) : loading ? '…' : '—', valueSize: 'compact', description: `${formatPhDate(rangeStart)} – ${formatPhDate(actualDate)} · Estimasi reward ${amountCallAvailable ? formatPhCurrency(summary?.total_estimated_reward ?? null) : loading ? 'menghitung…' : 'belum tersedia'}`, icon: <HandCoins />, accent: 'green' },
          { id: 'managed-ph-visits', label: 'Kunjungan PH', value: !canLoadVisits ? '—' : data?.visits ? new Intl.NumberFormat('id-ID').format(data.visits.summary.visit_count) : loading ? '…' : '—', description: `${formatPhDate(rangeStart)} – ${formatPhDate(actualDate)}`, icon: <CalendarCheck2 />, accent: 'violet' },
          { id: 'managed-visited-debtors', label: 'Debitur dikunjungi', value: !canLoadVisits ? '—' : data?.visits ? new Intl.NumberFormat('id-ID').format(data.visits.summary.debtor_count) : loading ? '…' : '—', description: `${formatPhDate(rangeStart)} – ${formatPhDate(actualDate)}`, icon: <UsersRound />, accent: 'teal' },
        ]}
        ariaLabel="Ringkasan dashboard PH kelolaan"
        columns={4}
      />

      {data?.accounts.amount_call.message && <p className="mapped-ph-data-note">{data.accounts.amount_call.message}</p>}
      {error && <div className="mapped-ph-error" role="alert"><span>{error}</span><Button variant="outline" size="sm" onClick={() => setReload((value) => value + 1)}><RefreshCw size={14} /> Coba lagi</Button></div>}

      <div className="mapped-ph-followup-grid">
        <Card className="panel-card mapped-ph-target-card">
          <CardHeader className="panel-heading">
            <div><CardTitle>Target kunjungan dari janji bayar</CardTitle><CardDescription>PTP, PET, PPK, LNS, dan RES dengan tanggal janji dalam rentang terpilih.</CardDescription></div>
            <Button asChild variant="outline" size="sm"><Link to="/hapus-buku/account-handle">Semua kelolaan <ArrowRight size={14} /></Link></Button>
          </CardHeader>
          <CardContent className="mapped-ph-target-list" aria-busy={loading}>
            {loading && !data && <><Skeleton className="h-16 w-full" /><Skeleton className="h-16 w-full" /><Skeleton className="h-16 w-full" /></>}
            {targets.map((item) => {
              const date = item.last_promise_at || ''
              const distance = dateDistance(date, today)
              const timingClass = distance !== null && distance < 0 ? 'overdue' : distance === 0 ? 'today' : 'upcoming'
              return <div className="mapped-ph-target-row" key={`${item.kode_kantor}:${item.nomor_rekening}`}>
                <div className={`mapped-ph-target-date ${timingClass}`}><strong>{formatPhDate(date)}</strong><span>{promiseTiming(date, today)}</span></div>
                <div className="mapped-ph-target-copy">
                  <div className="mapped-ph-target-title"><Link to={accountPath(item.nomor_rekening, closingDate, actualDate, rangeStart)}><strong>{item.nama_nasabah || 'Nama tidak tersedia'}</strong></Link><Badge variant="outline">{item.last_promise_code}</Badge></div>
                  <small>{item.nomor_rekening} · {item.nama_kantor || `Kantor ${item.kode_kantor || '—'}`}</small>
                  <small>Nominal janji {formatPhCurrency(item.last_promise_amount ?? null)}</small>
                </div>
                <Button asChild variant="outline" size="sm"><Link to={visitPath(item.nomor_rekening, closingDate, actualDate, rangeStart)}><CalendarClock size={14} /> Catat kunjungan</Link></Button>
              </div>
            })}
            {!loading && !error && targets.length === 0 && <div className="mapped-ph-empty"><CalendarClock size={18} /><strong>Belum ada janji bayar pada rentang ini</strong><span>Janji dengan tanggal dalam rentang yang dipilih akan muncul sebagai target kunjungan.</span></div>}
          </CardContent>
          {data && <div className="mapped-ph-target-footer"><span>Closing {formatPhDate(closingDate)} · Actual {formatPhDate(actualDate)} WIB</span><span>{targets.length} target ditampilkan</span></div>}
        </Card>

        <Card className="panel-card mapped-ph-reward-card">
          <CardHeader className="panel-heading">
            <div><CardTitle>Estimasi reward</CardTitle><CardDescription>Dihitung dari Amount Collect kelolaan Anda.</CardDescription></div>
          </CardHeader>
          <CardContent className="mapped-ph-reward-content">
            <div className="mapped-ph-reward-total"><span>Total estimasi</span><strong>{amountCallAvailable ? formatPhCurrency(summary?.total_estimated_reward ?? null) : loading ? '…' : '—'}</strong></div>
            <div className="mapped-ph-reward-rates">
              <span>≤2019 <strong>{amountCallAvailable ? formatPhCurrency(summary?.reward_before_2020 ?? null) : '—'}</strong><small>15%</small></span>
              <span>2020–2023 <strong>{amountCallAvailable ? formatPhCurrency(summary?.reward_2020_2023 ?? null) : '—'}</strong><small>12,5%</small></span>
              <span>2024–2026 <strong>{amountCallAvailable ? formatPhCurrency(summary?.reward_2024_2026 ?? null) : '—'}</strong><small>10%</small></span>
            </div>
            <p>Periode {formatPhDate(rangeStart)} – {formatPhDate(actualDate)}</p>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
