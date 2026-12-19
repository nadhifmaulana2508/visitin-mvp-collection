import { useCallback, useEffect, useMemo, useRef, useState, type ComponentType, type FormEvent } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router-dom'
import type { ColumnDef } from '@tanstack/react-table'
import { Icon } from '@iconify/react'
import { ArrowUpRight, Building2, CalendarClock, CalendarDays, Check, CheckCircle2, ChevronLeft, ChevronRight, CircleAlert, ClipboardCheck, FolderKanban, LoaderCircle, Phone, Search, UserRound, UserRoundCog, UsersRound, X } from 'lucide-react'
import { toast } from 'sonner'
import { VisitinTable, type DataTableDateRange } from '@/components/data-table'
import { VisitinKpis } from '@/components/visitin-kpis'
import { PageHeader } from '@/components/page-header'
import { creditMenuItems } from '@/components/credit-navigation'
import { PillBadge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { TableCell, TableRow } from '@/components/ui/table'
import { appContext } from '@/lib/app-context'
import { lineMdIcons } from '@/lib/line-md-icons'
import {
  addCreditReferralFollowUp,
  assignCreditReferral,
  createCreditReferral,
  finalizeCreditReferral,
  loadCreditAos,
  loadCreditAgenda,
  loadCreditReferral,
  loadCreditReferrals,
  loadCreditWorkflow,
  loadCreditWorkflowOffices,
  saveCreditReferralRac,
  type CreditReferral,
  type CreditWorkflowAo,
  type CreditWorkflowBootstrap,
} from '@/lib/credit-workflow-api'

const basePath = appContext?.basePath || ''
const dateToday = new Date().toLocaleDateString('en-CA')

type ReferralDateRange = NonNullable<DataTableDateRange>
const EMPTY_CREDIT_REFERRALS: CreditReferral[] = []

function localDateString(date: Date) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function referralDateRange(preset: Exclude<ReferralDateRange['preset'], 'custom'>, now = new Date()): ReferralDateRange {
  const today = localDateString(now)
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  if (preset === 'today') return { preset, from: today, to: today }
  if (preset === 'week') {
    start.setDate(start.getDate() - ((start.getDay() + 6) % 7))
    return { preset, from: localDateString(start), to: today }
  }
  if (preset === 'month') return { preset, from: localDateString(new Date(now.getFullYear(), now.getMonth(), 1)), to: today }
  if (preset === '30days') {
    start.setDate(start.getDate() - 29)
    return { preset, from: localDateString(start), to: today }
  }
  return { preset: 'year', from: localDateString(new Date(now.getFullYear(), 0, 1)), to: today }
}

function previousReferralRange(range: ReferralDateRange): { from: string; to: string; label: string } {
  const from = new Date(`${range.from}T00:00:00`)
  const shift = (date: Date, days: number) => {
    const next = new Date(date)
    next.setDate(next.getDate() + days)
    return next
  }
  if (range.preset === 'today') {
    const previous = localDateString(shift(from, -1))
    return { from: previous, to: previous, label: 'kemarin' }
  }
  if (range.preset === 'week') {
    return { from: localDateString(shift(from, -7)), to: localDateString(shift(from, -1)), label: 'minggu lalu' }
  }
  if (range.preset === 'month') {
    const previousMonthStart = new Date(from.getFullYear(), from.getMonth() - 1, 1)
    const previousMonthEnd = new Date(from.getFullYear(), from.getMonth(), 0)
    return { from: localDateString(previousMonthStart), to: localDateString(previousMonthEnd), label: 'bulan lalu' }
  }
  if (range.preset === '30days') {
    const previousEnd = shift(from, -1)
    return { from: localDateString(shift(previousEnd, -29)), to: localDateString(previousEnd), label: '30 hari sebelumnya' }
  }
  const previousYear = from.getFullYear() - 1
  return { from: `${previousYear}-01-01`, to: `${previousYear}-12-31`, label: 'tahun lalu' }
}

function matchesReferralSearch(item: CreditReferral, search: string) {
  const query = search.trim().toLocaleLowerCase('id-ID')
  if (!query) return true
  const activity = item.updated_at || item.created_at || ''
  const values = [
    item.customer_name,
    item.phone_number,
    item.business_summary,
    item.location_note,
    item.nama_kantor,
    item.kode_kantor,
    item.referrer_name,
    item.referrer_id,
    item.assigned_name,
    item.assigned_to,
    statusText(item),
    activity,
    activity.slice(0, 10),
    formatDate(activity),
  ]
  return values.some((value) => String(value ?? '').toLocaleLowerCase('id-ID').includes(query))
}

function periodComparison(current: number, previous: number, periodLabel: string, lowerIsBetter = false) {
  const difference = current - previous
  const percentage = previous === 0 ? null : Math.round((Math.abs(difference) / previous) * 100)
  const direction = difference > 0 ? 'up' : difference < 0 ? 'down' : 'flat'
  const icon = <Icon icon={lineMdIcons[direction === 'up' ? 'arrow-up' : direction === 'down' ? 'arrow-down' : 'minus']} />
  const amount = difference > 0 ? `+${difference}` : `${difference}`
  const label = difference === 0 ? '0%' : percentage === null ? amount : `${amount} · ${percentage}%`
  const favorable = difference === 0 || (lowerIsBetter ? difference < 0 : difference > 0)
  const action = difference === 0 ? 'Tidak berubah' : difference > 0 ? `Naik ${difference}` : `Turun ${Math.abs(difference)}`
  return {
    direction,
    icon,
    label,
    context: `vs ${periodLabel}`,
    title: `${action}${percentage === null || difference === 0 ? '' : ` (${percentage}%)`} dibanding ${periodLabel}`,
    tone: difference === 0 ? 'neutral' : favorable ? 'positive' : 'negative',
  } as const
}

function formatDate(value?: string | null) {
  if (!value) return 'Belum ada'
  const date = new Date(value.replace(' ', 'T'))
  return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }).format(date)
}

function statusText(item: CreditReferral) {
  switch (item.workflow_status) {
    case 'MENUNGGU_PENUGASAN': return 'Menunggu penugasan AO'
    case 'FOLLOW_UP_AWAL': return 'Follow-up awal'
    case 'RAC_TIDAK_LOLOS': return 'Tidak lolos RAC'
    case 'PIPELINE': return 'Dalam pipeline'
    case 'KREDIT_TERJADI': return 'Kredit terjadi'
    case 'TIDAK_MENJADI_KREDIT': return 'Tidak menjadi kredit'
  }
}

function StatusBadge({ item }: { item: CreditReferral }) {
  const config = {
    MENUNGGU_PENUGASAN: { tone: 'warning' as const, icon: <Icon icon={lineMdIcons.calendar} /> },
    FOLLOW_UP_AWAL: { tone: 'info' as const, icon: <Icon icon={lineMdIcons.phone} /> },
    RAC_TIDAK_LOLOS: { tone: 'danger' as const, icon: <Icon icon={lineMdIcons['alert-circle']} /> },
    PIPELINE: { tone: 'info' as const, icon: <Icon icon={lineMdIcons.folder} /> },
    KREDIT_TERJADI: { tone: 'success' as const, icon: <Icon icon={lineMdIcons['briefcase-check-filled']} /> },
    TIDAK_MENJADI_KREDIT: { tone: 'neutral' as const, icon: <Icon icon={lineMdIcons['briefcase-minus-filled']} /> },
  }[item.workflow_status]
  return <PillBadge tone={config.tone} icon={config.icon} className={`credit-status credit-status-${item.workflow_status.toLowerCase()}`}>{statusText(item)}</PillBadge>
}

function CreditAgendaCalendar({ items, loading, onOpen }: { items: CreditReferral[]; loading: boolean; onOpen: (item: CreditReferral) => void }) {
  const [selectedDate, setSelectedDate] = useState(dateToday)
  const selected = new Date(`${selectedDate}T00:00:00`)
  const monthStart = new Date(selected.getFullYear(), selected.getMonth(), 1)
  const gridStart = new Date(monthStart)
  gridStart.setDate(monthStart.getDate() - ((monthStart.getDay() + 6) % 7))
  const days = Array.from({ length: 42 }, (_, index) => {
    const day = new Date(gridStart)
    day.setDate(gridStart.getDate() + index)
    return day
  })
  const itemsByDate = useMemo(() => {
    const grouped = new Map<string, CreditReferral[]>()
    for (const item of items) {
      if (!item.agenda_date) continue
      const dateItems = grouped.get(item.agenda_date) ?? []
      dateItems.push(item)
      grouped.set(item.agenda_date, dateItems)
    }
    return grouped
  }, [items])
  const selectedItems = itemsByDate.get(selectedDate) ?? []
  const monthLabel = new Intl.DateTimeFormat('id-ID', { month: 'long', year: 'numeric' }).format(selected)
  const selectedLabel = new Intl.DateTimeFormat('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(selected)
  const moveMonth = (offset: number) => setSelectedDate(localDateString(new Date(selected.getFullYear(), selected.getMonth() + offset, 1)))

  return <section className="credit-agenda-calendar" aria-label="Kalender agenda tindak lanjut AO">
    <div className="credit-agenda-calendar-header">
      <div className="credit-agenda-calendar-heading"><CalendarDays size={18} /><div><strong>Agenda tindak lanjut</strong><span>{items.length} jadwal aktif</span></div></div>
      <div className="credit-agenda-calendar-navigation">
        <Button type="button" variant="outline" size="sm" onClick={() => setSelectedDate(dateToday)}>Hari ini</Button>
        <Button type="button" variant="outline" size="icon" aria-label="Bulan sebelumnya" onClick={() => moveMonth(-1)}><ChevronLeft size={16} /></Button>
        <strong aria-live="polite">{monthLabel}</strong>
        <Button type="button" variant="outline" size="icon" aria-label="Bulan berikutnya" onClick={() => moveMonth(1)}><ChevronRight size={16} /></Button>
      </div>
    </div>
    <div className="credit-agenda-calendar-grid" role="grid" aria-label={monthLabel}>
      {['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'].map((weekday) => <span className="credit-agenda-weekday" role="columnheader" key={weekday}>{weekday}</span>)}
      {days.map((day) => {
        const key = localDateString(day)
        const count = itemsByDate.get(key)?.length ?? 0
        const inMonth = day.getMonth() === selected.getMonth()
        return <button
          type="button"
          role="gridcell"
          key={key}
          aria-label={`${new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'long' }).format(day)}${count ? `, ${count} jadwal` : ', tidak ada jadwal'}`}
          aria-pressed={key === selectedDate}
          className={`credit-agenda-day${inMonth ? '' : ' is-outside'}${key === dateToday ? ' is-today' : ''}${key === selectedDate ? ' is-selected' : ''}${count ? ' has-events' : ''}`}
          onClick={() => setSelectedDate(key)}
        >
          <span>{day.getDate()}</span>
          {count > 0 && <small>{count}</small>}
        </button>
      })}
    </div>
    <div className="credit-agenda-day-list">
      <div className="credit-agenda-day-list-header"><div><strong>{selectedLabel}</strong><span>{selectedItems.length ? `${selectedItems.length} jadwal` : 'Tidak ada jadwal'}</span></div></div>
      {loading ? <div className="credit-agenda-empty"><LoaderCircle size={16} className="credit-spinner" />Memuat agenda…</div>
        : selectedItems.length ? <div className="credit-agenda-events">{selectedItems.map((item) => <article className="credit-agenda-event" key={item.id}>
          <div className="credit-agenda-event-marker" aria-hidden="true" />
          <div className="credit-agenda-event-content">
            <div className="credit-agenda-event-title"><strong>{item.customer_name}</strong><StatusBadge item={item} /></div>
            <span>{item.agenda_step || 'Follow-up'}</span>
            <small><Building2 size={13} />{item.nama_kantor || item.kode_kantor}{item.agenda_method ? ` · ${item.agenda_method === 'TELEPON' ? 'Telepon' : item.agenda_method === 'WHATSAPP' ? 'WhatsApp' : item.agenda_method === 'KUNJUNGAN' ? 'Kunjungan' : 'Lainnya'}` : ''}</small>
          </div>
          <Button type="button" variant="outline" size="icon" aria-label={`Buka detail ${item.customer_name}`} onClick={() => onOpen(item)}><ArrowUpRight size={15} /></Button>
        </article>)}</div>
        : <div className="credit-agenda-empty"><CalendarDays size={17} /><span>Tidak ada jadwal pada tanggal ini. Pilih tanggal bertanda agenda untuk melihat tindak lanjut.</span></div>}
    </div>
  </section>
}

function workflowError(error: unknown) {
  return error instanceof Error ? error.message : 'Permintaan gagal. Coba lagi.'
}

export function CreditWorkflowPage() {
  const { pathname } = useLocation()
  const [searchParams, setSearchParams] = useSearchParams()
  const isOverview = pathname === '/credit'
  const isAssignment = pathname.startsWith('/credit/assignment')
  const isPipeline = pathname.startsWith('/credit/pipeline')
  const isAgenda = pathname.startsWith('/credit/agenda')
  const isReferralList = !isOverview && !isAssignment && !isAgenda && !isPipeline
  const [bootstrap, setBootstrap] = useState<CreditWorkflowBootstrap | null>(null)
  const bootstrapCache = useRef<CreditWorkflowBootstrap | null>(null)
  const officesLoaded = useRef(false)
  const refreshGeneration = useRef(0)
  const [items, setItems] = useState<CreditReferral[]>([])
  const [pipelineItems, setPipelineItems] = useState<CreditReferral[]>([])
  const [selected, setSelected] = useState<CreditReferral | null>(null)
  const [search, setSearch] = useState('')
  const [settledSearch, setSettledSearch] = useState(search)
  const [activeKpiFilter, setActiveKpiFilter] = useState<string | null>(null)
  const [dateRange, setDateRange] = useState<ReferralDateRange | null>(() => referralDateRange('month'))
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [saving, setSaving] = useState(false)
  const [createOpen, setCreateOpen] = useState(false)
  const [detailOpen, setDetailOpen] = useState(false)
  const [newProspect, setNewProspect] = useState({ customer_name: '', phone_number: '', business_summary: '', location_note: '', kode_kantor: '' })
  const [followUp, setFollowUp] = useState({ method: 'TELEPON', result: '', next_step: '', next_follow_up_date: '' })
  const [racNote, setRacNote] = useState('')
  const [finalNote, setFinalNote] = useState('')
  const [assignmentId, setAssignmentId] = useState<number | null>(null)
  const [assignmentAo, setAssignmentAo] = useState('')
  const [aoList, setAoList] = useState<CreditWorkflowAo[]>([])
  const [aoLoading, setAoLoading] = useState(false)
  const shouldEnrichNames = !['localhost', '127.0.0.1', '::1'].includes(window.location.hostname)
  const searchKey = isReferralList ? '' : settledSearch.trim()

  useEffect(() => {
    setActiveKpiFilter(null)
  }, [pathname])

  useEffect(() => {
    const timeout = window.setTimeout(() => setSettledSearch(search), 250)
    return () => window.clearTimeout(timeout)
  }, [search])

  const refresh = useCallback(async () => {
    const generation = ++refreshGeneration.current
    setLoading(true)
    setLoadError('')
    try {
      if (isOverview) {
        if (!bootstrapCache.current) {
          const initial = await loadCreditWorkflow(basePath)
          if (generation !== refreshGeneration.current) return
          bootstrapCache.current = initial
          setBootstrap(initial)
        }
        const [referrals, pipeline] = await Promise.all([
          bootstrapCache.current?.permissions.can_view_referrals
            ? loadCreditReferrals(basePath, 'referrals', '', false)
            : Promise.resolve({ items: [] as CreditReferral[] }),
          bootstrapCache.current?.permissions.can_view_pipeline
            ? loadCreditReferrals(basePath, 'pipeline', '', false)
            : Promise.resolve({ items: [] as CreditReferral[] }),
        ])
        if (generation !== refreshGeneration.current) return
        setItems(referrals.items)
        setPipelineItems(pipeline.items)
      } else {
        const bootstrapRequest = bootstrapCache.current ? Promise.resolve(bootstrapCache.current) : loadCreditWorkflow(basePath)
        const listRequest = isAgenda
          ? loadCreditAgenda(basePath)
          : loadCreditReferrals(basePath, isPipeline ? 'pipeline' : 'referrals', searchKey, false)
        const [initial, results] = await Promise.all([bootstrapRequest, listRequest])
        if (generation !== refreshGeneration.current) return
        bootstrapCache.current = initial
        setBootstrap(initial)
        setItems(results.items)
        setPipelineItems([])
        if (!isAgenda && shouldEnrichNames && results.items.length > 0) {
          void loadCreditReferrals(basePath, isPipeline ? 'pipeline' : 'referrals', searchKey, true)
            .then((namedResults) => {
              if (generation === refreshGeneration.current) setItems(namedResults.items)
            })
            .catch((error: unknown) => console.warn('Nama pegawai kredit belum berhasil diperbarui.', error))
        }
      }
    } catch (error) {
      if (generation === refreshGeneration.current) setLoadError(workflowError(error))
    } finally {
      if (generation === refreshGeneration.current) setLoading(false)
    }
  }, [basePath, isOverview, isPipeline, isAgenda, searchKey, shouldEnrichNames])

  useEffect(() => {
    void refresh()
    return () => { refreshGeneration.current += 1 }
  }, [refresh])

  useEffect(() => {
    if (!createOpen || !bootstrap || officesLoaded.current) return
    officesLoaded.current = true
    void loadCreditWorkflowOffices(basePath).then((offices) => {
      setBootstrap((current) => current ? { ...current, offices } : current)
    }).catch((error: unknown) => {
      officesLoaded.current = false
      toast.error(workflowError(error))
    })
  }, [createOpen, bootstrap])

  useEffect(() => {
    if (searchParams.get('new') !== '1' || !bootstrap?.permissions.can_input) return
    setCreateOpen(true)
    const nextParams = new URLSearchParams(searchParams)
    nextParams.delete('new')
    setSearchParams(nextParams, { replace: true })
  }, [bootstrap, searchParams, setSearchParams])

  const dateFilteredItems = useMemo(() => {
    if (!dateRange) return items
    return items.filter((item) => {
      const activityDate = (item.updated_at || item.created_at || '').slice(0, 10)
      return activityDate >= dateRange.from && activityDate <= dateRange.to
    })
  }, [items, dateRange])
  const searchedReferralItems = useMemo(() => {
    return items.filter((item) => matchesReferralSearch(item, search))
  }, [items, search])
  const summaryItems = useMemo(() => isOverview || isAgenda
    ? items
    : dateFilteredItems
      .filter((item) => !isAssignment || item.workflow_status === 'MENUNGGU_PENUGASAN')
      .filter((item) => matchesReferralSearch(item, search)),
  [isOverview, isAgenda, items, dateFilteredItems, isAssignment, search])
  const comparisonRange = !isOverview && !isAgenda && dateRange && dateRange.preset !== 'custom' ? previousReferralRange(dateRange) : null
  const previousSummaryItems = useMemo(() => {
    if (!comparisonRange) return []
    return items.filter((item) => {
      const activityDate = (item.updated_at || item.created_at || '').slice(0, 10)
      return activityDate >= comparisonRange.from
        && activityDate <= comparisonRange.to
        && (!isAssignment || item.workflow_status === 'MENUNGGU_PENUGASAN')
        && matchesReferralSearch(item, search)
    })
  }, [items, comparisonRange, search, isAssignment])
  const counts = useMemo(() => ({
    assigned: summaryItems.filter((item) => item.assigned_to).length,
    waiting: summaryItems.filter((item) => item.workflow_status === 'MENUNGGU_PENUGASAN').length,
    completed: summaryItems.filter((item) => item.final_outcome || item.workflow_status === 'RAC_TIDAK_LOLOS').length,
  }), [summaryItems])
  const previousCounts = useMemo(() => ({
    assigned: previousSummaryItems.filter((item) => item.assigned_to).length,
    waiting: previousSummaryItems.filter((item) => item.workflow_status === 'MENUNGGU_PENUGASAN').length,
    completed: previousSummaryItems.filter((item) => item.final_outcome || item.workflow_status === 'RAC_TIDAK_LOLOS').length,
  }), [previousSummaryItems])
  const kpiTrends = comparisonRange ? {
    referrals: periodComparison(summaryItems.length, previousSummaryItems.length, comparisonRange.label),
    assigned: periodComparison(counts.assigned, previousCounts.assigned, comparisonRange.label),
    action: periodComparison(
      isPipeline ? counts.completed : counts.waiting,
      isPipeline ? previousCounts.completed : previousCounts.waiting,
      comparisonRange.label,
      !isPipeline,
    ),
  } : null

  const openDetail = useCallback(async (item: CreditReferral) => {
    try {
      const detail = await loadCreditReferral(basePath, item.id)
      setSelected(detail)
      setDetailOpen(true)
      setRacNote(detail.rac_note || '')
      setFinalNote(detail.final_note || '')
    } catch (error) {
      toast.error('Detail prospek gagal dimuat', { description: workflowError(error) })
    }
  }, [])

  async function reloadDetail() {
    if (!selected) return
    const detail = await loadCreditReferral(basePath, selected.id)
    setSelected(detail)
    await refresh()
  }

  async function submitReferral(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSaving(true)
    try {
      await createCreditReferral(basePath, newProspect)
      toast.success('Referal prospek kredit dicatat')
      setNewProspect({ customer_name: '', phone_number: '', business_summary: '', location_note: '', kode_kantor: '' })
      setCreateOpen(false)
      await refresh()
    } catch (error) {
      toast.error('Referal gagal disimpan', { description: workflowError(error) })
    } finally {
      setSaving(false)
    }
  }

  const openAssignment = useCallback(async (item: CreditReferral) => {
    setAssignmentId(item.id)
    setAssignmentAo(item.assigned_to || '')
    setAoList([])
    setAoLoading(true)
    try {
      const result = await loadCreditAos(basePath, item.kode_kantor)
      setAoList(result.items)
    } catch (error) {
      toast.error('Daftar AO gagal dimuat', { description: workflowError(error) })
      setAssignmentId(null)
    } finally {
      setAoLoading(false)
    }
  }, [])

  async function submitAssignment(item: CreditReferral) {
    if (!assignmentAo) return
    setSaving(true)
    try {
      await assignCreditReferral(basePath, { referral_id: item.id, assigned_to: assignmentAo })
      toast.success('Prospek diteruskan ke AO Kredit')
      setAssignmentId(null)
      await refresh()
    } catch (error) {
      toast.error('Penugasan gagal', { description: workflowError(error) })
    } finally {
      setSaving(false)
    }
  }

  async function submitFollowUp(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!selected) return
    setSaving(true)
    try {
      await addCreditReferralFollowUp(basePath, { referral_id: selected.id, ...followUp, follow_up_date: dateToday, next_follow_up_date: followUp.next_follow_up_date || undefined })
      toast.success('Follow-up disimpan')
      setFollowUp({ method: 'TELEPON', result: '', next_step: '', next_follow_up_date: '' })
      await reloadDetail()
    } catch (error) {
      toast.error('Follow-up gagal disimpan', { description: workflowError(error) })
    } finally {
      setSaving(false)
    }
  }

  async function chooseRac(rac_result: 'LOLOS' | 'TIDAK_LOLOS') {
    if (!selected) return
    setSaving(true)
    try {
      await saveCreditReferralRac(basePath, { referral_id: selected.id, rac_result, rac_note: racNote })
      toast.success(rac_result === 'LOLOS' ? 'Prospek masuk pipeline' : 'Prospek ditutup: tidak lolos RAC')
      await reloadDetail()
    } catch (error) {
      toast.error('Hasil RAC gagal disimpan', { description: workflowError(error) })
    } finally {
      setSaving(false)
    }
  }

  async function chooseFinal(final_outcome: 'KREDIT_TERJADI' | 'TIDAK_MENJADI_KREDIT') {
    if (!selected) return
    setSaving(true)
    try {
      await finalizeCreditReferral(basePath, { referral_id: selected.id, final_outcome, final_note: finalNote })
      toast.success('Hasil akhir prospek dicatat')
      await reloadDetail()
    } catch (error) {
      toast.error('Hasil akhir gagal disimpan', { description: workflowError(error) })
    } finally {
      setSaving(false)
    }
  }

  const canAssign = bootstrap?.permissions.can_assign === true
  const canViewPipeline = bootstrap?.permissions.can_view_pipeline === true
  const isAssignedAo = bootstrap?.permissions.is_credit_ao === true && selected?.assigned_to === appContext?.user?.employeeId
  const canWorkSelected = isAssignedAo || appContext?.user?.role === 'developer'
  const selectedActive = selected && !selected.final_outcome && selected.rac_result !== 'TIDAK_LOLOS'
  const followUpPermission = selected?.rac_result === 'LOLOS'
    ? bootstrap?.permissions.can_pipeline_follow_up
    : bootstrap?.permissions.can_initial_follow_up
  const canAddFollowUp = Boolean(selectedActive && selected?.assigned_to && canWorkSelected && followUpPermission)
  const visibleItems = useMemo(() => isAssignment
    ? items.filter((item) => item.workflow_status === 'MENUNGGU_PENUGASAN')
    : items,
  [isAssignment, items])
  const kpiFilteredItems = useMemo(() => {
    const baseItems = isReferralList ? searchedReferralItems : visibleItems
    switch (activeKpiFilter) {
      case 'assigned': return baseItems.filter((item) => Boolean(item.assigned_to))
      case 'waiting-assignment': return baseItems.filter((item) => item.workflow_status === 'MENUNGGU_PENUGASAN')
      case 'pipeline-active': return baseItems.filter((item) => !item.final_outcome)
      case 'pipeline-completed': return baseItems.filter((item) => Boolean(item.final_outcome))
      case 'agenda-overdue': return baseItems.filter((item) => Boolean(item.agenda_date && item.agenda_date < dateToday))
      case 'agenda-today': return baseItems.filter((item) => item.agenda_date === dateToday)
      default: return baseItems
    }
  }, [isReferralList, searchedReferralItems, visibleItems, activeKpiFilter, dateToday])
  const toggleKpiFilter = (filter: string) => setActiveKpiFilter((current) => current === filter ? null : filter)
  const title = creditMenuItems.find(({ path }) => path === (isOverview ? '/credit' : isAssignment ? '/credit/assignment' : isAgenda ? '/credit/agenda' : isPipeline ? '/credit/pipeline' : '/credit/referrals'))?.label || 'Kredit'
  const description = isOverview
    ? 'Pantau referal, penugasan AO, dan pipeline kredit sesuai cakupan Anda.'
    : isAssignment
      ? 'Pilih AO Kredit di cabang prospek untuk setiap referal yang belum ditugaskan.'
      : isAgenda
        ? 'Jadwal tindak lanjut prospek yang menjadi kelolaan Anda, termasuk jadwal yang sudah lewat.'
        : isPipeline
          ? 'Prospek yang lolos RAC dan sedang ditindaklanjuti AO sampai hasil akhir.'
          : 'Input referal dan pantau tindak lanjut prospek sebelum masuk pipeline.'
  const columns = useMemo<ColumnDef<CreditReferral, any>[]>(() => isAgenda ? [
    { accessorFn: (item) => item.agenda_date || '', id: 'schedule', header: 'Jadwal', cell: ({ row }) => <strong>{formatDate(row.original.agenda_date)}</strong> },
    { accessorFn: (item) => item.agenda_step || 'Follow-up', id: 'follow_up', header: 'Tindak lanjut', cell: ({ row }) => row.original.agenda_step || 'Follow-up' },
    { accessorKey: 'customer_name', id: 'customer', header: 'Prospek', cell: ({ row }) => <button type="button" className="credit-table-prospect" onClick={() => void openDetail(row.original)}><FolderKanban size={17} aria-hidden="true" /><span><strong>{row.original.customer_name}</strong><small>{row.original.business_summary || 'Usaha atau pekerjaan belum dicatat'}</small></span></button> },
    { accessorFn: (item) => item.nama_kantor || item.kode_kantor, id: 'branch', header: 'Cabang', filterFn: 'equalsString', meta: { filterVariant: 'select' }, cell: ({ row }) => <span className="credit-table-unit">{row.original.nama_kantor || row.original.kode_kantor}</span> },
    { accessorFn: (item) => statusText(item), id: 'status', header: 'Status', filterFn: 'equalsString', meta: { filterVariant: 'select' }, cell: ({ row }) => <StatusBadge item={row.original} /> },
    { id: 'actions', header: 'Aksi', accessorFn: () => '', enableSorting: false, enableColumnFilter: false, cell: ({ row }) => <Button className="credit-table-open-button" size="icon" variant="outline" aria-label={`Buka detail ${row.original.customer_name}`} onClick={() => void openDetail(row.original)}><ArrowUpRight size={15} /></Button> },
  ] : [
    { accessorKey: 'customer_name', id: 'customer', header: 'Prospek', cell: ({ row }) => <button type="button" className="credit-table-prospect" onClick={() => void openDetail(row.original)}><FolderKanban size={17} aria-hidden="true" /><span><strong>{row.original.customer_name}</strong><small>{row.original.business_summary || 'Usaha atau pekerjaan belum dicatat'}</small></span></button> },
    { accessorFn: (item) => item.nama_kantor || item.kode_kantor, id: 'branch', header: 'Cabang', filterFn: 'equalsString', meta: { filterVariant: 'select' }, cell: ({ row }) => <span className="credit-table-unit">{row.original.nama_kantor || row.original.kode_kantor}</span> },
    { accessorKey: 'referrer_name', id: 'referrer', header: 'Penginput', filterFn: 'equalsString', meta: { filterVariant: 'select' }, cell: ({ row }) => <span className="credit-table-person"><UserRound size={14} />{row.original.referrer_name || '—'}</span> },
    { accessorFn: (item) => item.assigned_name || 'Belum ditugaskan', id: 'assigned', header: 'AO pengelola', filterFn: 'equalsString', meta: { filterVariant: 'select' }, cell: ({ row }) => <span className="credit-table-person"><UserRoundCog size={14} />{row.original.assigned_name || 'Belum ditugaskan'}</span> },
    { accessorFn: (item) => statusText(item), id: 'status', header: 'Status', filterFn: 'equalsString', meta: { filterVariant: 'select' }, cell: ({ row }) => <StatusBadge item={row.original} /> },
    { accessorFn: (item) => item.updated_at || item.created_at || '', id: 'activity', header: 'Aktivitas', cell: ({ row }) => <span className="credit-table-date"><CalendarDays size={14} />{formatDate(row.original.updated_at || row.original.created_at)}</span> },
    { id: 'actions', header: 'Aksi', accessorFn: () => '', enableSorting: false, enableColumnFilter: false, cell: ({ row }) => <div className="credit-table-actions"><Button className="credit-table-open-button" size="icon" variant="outline" aria-label={`Buka detail ${row.original.customer_name}`} onClick={() => void openDetail(row.original)}><ArrowUpRight size={15} /></Button>{isAssignment && canAssign && row.original.workflow_status === 'MENUNGGU_PENUGASAN' && <Button size="sm" variant="outline" onClick={() => void openAssignment(row.original)}>Pilih AO</Button>}</div> },
  ], [isAgenda, openDetail, isAssignment, canAssign, openAssignment])
  const dateFilter = useMemo(() => !isAgenda ? {
    getDate: (item: CreditReferral) => item.updated_at || item.created_at,
    defaultPreset: 'month' as const,
    value: dateRange,
    onChange: setDateRange,
  } : undefined, [isAgenda, dateRange])
  const headerIcons: Record<string, ComponentType<{ size?: number; className?: string }>> = isAgenda ? {
    schedule: CalendarDays,
    follow_up: ClipboardCheck,
    customer: FolderKanban,
    branch: Building2,
    status: CheckCircle2,
    actions: ArrowUpRight,
  } : {
    customer: FolderKanban,
    branch: Building2,
    referrer: UserRound,
    assigned: UserRoundCog,
    status: CheckCircle2,
    activity: CalendarDays,
    actions: ArrowUpRight,
  }
  const prospectSearch = !isAgenda && <div className="credit-search"><Search size={16} /><Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder={isReferralList ? 'Cari prospek, cabang, penginput, status…' : 'Cari nama atau kontak'} aria-label="Cari prospek" /></div>
  const tableContent = <>
    {loadError && <div className="credit-list-state credit-list-error" role="alert"><CircleAlert size={18} /><span>{loadError}</span><Button variant="outline" size="sm" onClick={() => void refresh()}>Coba lagi</Button></div>}
    <VisitinTable
      columns={columns}
      data={loading || loadError ? EMPTY_CREDIT_REFERRALS : kpiFilteredItems}
      ariaLabel={isAgenda ? 'Jadwal tindak lanjut' : isPipeline ? 'Prospek dalam pipeline' : isAssignment ? 'Antrean penugasan AO' : 'Daftar prospek kredit'}
      toolbar={!isAgenda ? prospectSearch : undefined}
      externalFilterActive={!isAgenda && Boolean(search.trim())}
      onResetExternalFilters={!isAgenda ? () => setSearch('') : undefined}
      dateFilter={dateFilter}
      renderMobileRow={!isAgenda ? (row) => {
        const item = row.original
        const canAssignItem = isAssignment && canAssign && item.workflow_status === 'MENUNGGU_PENUGASAN'
        const isChoosingAo = canAssignItem && assignmentId === item.id
        return <article className="credit-mobile-prospect-card">
          <div className="credit-mobile-prospect-heading">
            <div className="credit-mobile-prospect-copy"><FolderKanban size={17} aria-hidden="true" /><span><strong>{item.customer_name}</strong><small>{item.business_summary || 'Usaha atau pekerjaan belum dicatat'}</small></span></div>
            <Button className="credit-table-open-button" size="icon" variant="outline" aria-label={`Buka detail ${item.customer_name}`} onClick={() => void openDetail(item)}><ArrowUpRight size={15} /></Button>
          </div>
          <div className="credit-mobile-prospect-status"><StatusBadge item={item} /><span className="credit-table-date"><CalendarDays size={14} />{formatDate(item.updated_at || item.created_at)}</span></div>
          <div className="credit-mobile-prospect-fields">
            <div><span>Cabang</span><strong>{item.nama_kantor || item.kode_kantor}</strong></div>
            <div><span>Penginput</span><strong>{item.referrer_name || '—'}</strong></div>
            <div className="credit-mobile-prospect-assigned"><span>AO pengelola</span><strong>{item.assigned_name || 'Belum ditugaskan'}</strong></div>
          </div>
          {canAssignItem && (isChoosingAo ? <div className="credit-mobile-assignment">
            {aoLoading ? <span className="credit-inline-loading"><LoaderCircle size={14} className="credit-spinner" /> Memuat AO cabang…</span> : <>
              <label htmlFor={`mobile-assignment-ao-${item.id}`}>Teruskan ke AO Kredit di {item.nama_kantor || item.kode_kantor}</label>
              <select id={`mobile-assignment-ao-${item.id}`} value={assignmentAo} onChange={(event) => setAssignmentAo(event.target.value)} aria-label={`Pilih AO untuk ${item.customer_name}`}><option value="">Pilih AO Kredit</option>{aoList.map((ao) => <option key={ao.employee_id} value={ao.employee_id}>{ao.full_name}</option>)}</select>
              {aoList.length === 0 && <small>Belum ada AO Kredit aktif di cabang ini.</small>}
              <div><Button size="sm" onClick={() => void submitAssignment(item)} disabled={saving || aoLoading || !assignmentAo}>Teruskan</Button><Button size="sm" variant="outline" onClick={() => setAssignmentId(null)} disabled={saving}>Batal</Button></div>
            </>}
          </div> : canAssignItem && <Button type="button" className="credit-mobile-assignment-trigger" variant="outline" size="sm" onClick={() => void openAssignment(item)}>Pilih AO</Button>)}
        </article>
      } : undefined}
      className="credit-table-wrap"
      variant="standard"
      enableSorting
      enableFiltering
      headerIcons={headerIcons}
      clientPagination={{ initialPageSize: 10, pageSizeOptions: [10, 25, 50], resultLabel: 'prospek', statusText: loading ? 'Memuat dari server' : 'Data diperbarui dari server' }}
      emptyContent={loading
        ? <span className="credit-table-empty-loading"><LoaderCircle size={16} className="credit-spinner" />{isAgenda ? 'Memuat agenda…' : 'Memuat prospek…'}</span>
        : <div className="credit-table-empty-content"><strong>{loadError ? 'Data belum tersedia' : isAgenda ? 'Belum ada jadwal tindak lanjut' : search ? 'Prospek tidak ditemukan' : isPipeline ? 'Belum ada prospek yang lolos RAC' : isAssignment ? 'Tidak ada referal yang menunggu penugasan' : 'Belum ada referal'}</strong><span>{loadError ? 'Coba muat ulang daftar.' : isAgenda ? 'Catat follow-up pada detail prospek dan isi tanggal jadwal berikutnya agar muncul di sini.' : search ? 'Coba kata kunci lain.' : isPipeline ? 'Prospek muncul setelah RAC dinyatakan lolos.' : isAssignment ? 'Referal yang belum memiliki AO akan muncul di sini.' : 'Referal dari pegawai akan muncul di sini.'}</span></div>}
      renderExpandedRow={(row) => {
        const item = row.original
        if (!isAssignment || assignmentId !== item.id) return null
        return <TableRow><TableCell colSpan={row.getVisibleCells().length}><div className="credit-table-assignment">
          {aoLoading ? <span className="credit-inline-loading"><LoaderCircle size={14} className="credit-spinner" /> Memuat AO cabang…</span> : <>
            <span>Teruskan ke AO Kredit di {item.nama_kantor || item.kode_kantor}</span>
            <select value={assignmentAo} onChange={(event) => setAssignmentAo(event.target.value)} aria-label={`Pilih AO untuk ${item.customer_name}`}><option value="">Pilih AO Kredit</option>{aoList.map((ao) => <option key={ao.employee_id} value={ao.employee_id}>{ao.full_name}</option>)}</select>
            <Button size="sm" onClick={() => void submitAssignment(item)} disabled={saving || !assignmentAo}>Teruskan</Button>
            <Button size="sm" variant="ghost" onClick={() => setAssignmentId(null)}>Batal</Button>
          </>}
        </div></TableCell></TableRow>
      }}
    />
  </>
  const referralList = isAgenda ? (
    <CreditAgendaCalendar items={loading || loadError ? [] : kpiFilteredItems} loading={loading} onOpen={(item) => void openDetail(item)} />
  ) : (
    <section className="credit-prospect-list">
      <div className="credit-table-content">{tableContent}</div>
    </section>
  )

  return <div className="page-stack credit-workflow-page">
    <PageHeader
      className="credit-workflow-header"
      title={title}
      description={description}
    />

    <VisitinKpis
      ariaLabel="Ringkasan prospek"
      items={[
        { label: isOverview ? 'Prospek sebelum pipeline' : isPipeline ? 'Dalam pipeline' : isAssignment ? 'Menunggu penugasan' : isAgenda ? 'Jadwal AO' : 'Referal ditemukan', value: loading ? '—' : isPipeline ? summaryItems.filter((item) => !item.final_outcome).length : summaryItems.length, icon: <UsersRound size={17} />, trend: kpiTrends?.referrals, ...(isPipeline ? { onClick: () => toggleKpiFilter('pipeline-active'), active: activeKpiFilter === 'pipeline-active' } : {}) },
        { label: isAgenda ? 'Terlambat' : isOverview ? 'Pipeline aktif' : 'Sudah ada AO', value: loading ? '—' : isAgenda ? items.filter((item) => Boolean(item.agenda_date && item.agenda_date < dateToday)).length : isOverview ? pipelineItems.filter((item) => !item.final_outcome).length : summaryItems.filter((item) => Boolean(item.assigned_to)).length, icon: <UserRound size={17} />, trend: kpiTrends?.assigned, ...(isReferralList ? { onClick: () => toggleKpiFilter('assigned'), active: activeKpiFilter === 'assigned' } : isAgenda ? { onClick: () => toggleKpiFilter('agenda-overdue'), active: activeKpiFilter === 'agenda-overdue' } : {}) },
        { label: isAgenda ? 'Jadwal hari ini' : isOverview ? 'Menunggu penugasan' : isPipeline ? 'Hasil akhir' : 'Perlu tindakan', value: loading ? '—' : isAgenda ? items.filter((item) => item.agenda_date === dateToday).length : isOverview ? counts.waiting : isPipeline ? summaryItems.filter((item) => Boolean(item.final_outcome)).length : summaryItems.filter((item) => item.workflow_status === 'MENUNGGU_PENUGASAN').length, icon: <CalendarClock size={17} />, trend: kpiTrends?.action, ...(isReferralList ? { onClick: () => toggleKpiFilter('waiting-assignment'), active: activeKpiFilter === 'waiting-assignment' } : isPipeline ? { onClick: () => toggleKpiFilter('pipeline-completed'), active: activeKpiFilter === 'pipeline-completed' } : isAgenda ? { onClick: () => toggleKpiFilter('agenda-today'), active: activeKpiFilter === 'agenda-today' } : {}) },
      ]}
    />

    {isOverview && <div className="credit-overview-links">
      <Link to="/credit/referrals"><span className="credit-overview-icon"><ClipboardCheck size={18} /></span><span><strong>Prospek</strong><small>Input dan tindak lanjut sebelum RAC</small></span><span className="credit-overview-count">{items.length}</span></Link>
      {canAssign && <Link to="/credit/assignment"><span className="credit-overview-icon"><UsersRound size={18} /></span><span><strong>Penugasan AO</strong><small>Referal yang menunggu AO</small></span><span className="credit-overview-count">{counts.waiting}</span></Link>}
      {canViewPipeline && <Link to="/credit/pipeline"><span className="credit-overview-icon"><CalendarClock size={18} /></span><span><strong>Pipeline Kredit</strong><small>Prospek lolos RAC sampai hasil akhir</small></span><span className="credit-overview-count">{pipelineItems.length}</span></Link>}
    </div>}
    {isPipeline && !canViewPipeline && <div className="credit-access-note" role="note">Pipeline kredit belum tersedia untuk akun ini.</div>}

    {!isOverview && referralList}

    <Dialog open={createOpen} onOpenChange={setCreateOpen}>
      <DialogContent className="credit-workflow-dialog">
        <DialogHeader><DialogTitle>Input referal prospek kredit</DialogTitle><DialogDescription>Referalkan calon nasabah dari cabang mana pun. Penginput tercatat otomatis dari sesi Anda.</DialogDescription></DialogHeader>
        <form onSubmit={(event) => void submitReferral(event)} className="credit-form">
          <div className="credit-field"><Label htmlFor="credit-customer-name">Nama calon nasabah</Label><Input id="credit-customer-name" value={newProspect.customer_name} onChange={(event) => setNewProspect({ ...newProspect, customer_name: event.target.value })} autoComplete="name" required /></div>
          <div className="credit-field"><Label htmlFor="credit-customer-phone">Nomor kontak</Label><Input id="credit-customer-phone" value={newProspect.phone_number} onChange={(event) => setNewProspect({ ...newProspect, phone_number: event.target.value })} inputMode="tel" autoComplete="tel" required /></div>
          <div className="credit-field"><Label htmlFor="credit-customer-office">Cabang prospek</Label><select id="credit-customer-office" className="credit-select" value={newProspect.kode_kantor} onChange={(event) => setNewProspect({ ...newProspect, kode_kantor: event.target.value })} required><option value="">Pilih cabang calon nasabah</option>{bootstrap?.offices.filter((office) => office.kode_kantor !== '000').map((office) => <option key={office.kode_kantor} value={office.kode_kantor}>{office.nama_kantor}</option>)}</select><small>Cabang prospek berbeda dari cabang penginput? Tetap bisa dipilih.</small></div>
          <div className="credit-field"><Label htmlFor="credit-business">Gambaran usaha atau pekerjaan <span>(opsional)</span></Label><Input id="credit-business" value={newProspect.business_summary} onChange={(event) => setNewProspect({ ...newProspect, business_summary: event.target.value })} placeholder="Contoh: usaha toko bahan bangunan" /></div>
          <div className="credit-field"><Label htmlFor="credit-location">Lokasi atau catatan referal <span>(opsional)</span></Label><Textarea id="credit-location" rows={3} value={newProspect.location_note} onChange={(event) => setNewProspect({ ...newProspect, location_note: event.target.value })} /></div>
          <DialogFooter><Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>Batal</Button><Button type="submit" disabled={saving || !bootstrap?.permissions.can_input}>{saving ? 'Menyimpan…' : 'Simpan referal'}</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>

    <Dialog open={detailOpen} onOpenChange={setDetailOpen}>
      <DialogContent className="credit-workflow-dialog credit-detail-dialog">
        <DialogHeader><DialogTitle>{selected?.customer_name || 'Detail prospek'}</DialogTitle><DialogDescription>Cabang prospek {selected?.nama_kantor || selected?.kode_kantor} · Referal dari {selected?.referrer_name}{selected?.referrer_branch_name ? `, ${selected.referrer_branch_name}` : ''}</DialogDescription></DialogHeader>
        {selected && <div className="credit-detail-content">
          <div className="credit-detail-status"><StatusBadge item={selected} /><span>Masuk {formatDate(selected.created_at)}</span></div>
          <div className="credit-detail-facts"><div><small>Nomor kontak</small><strong>{selected.phone_number}</strong></div><div><small>Usaha / pekerjaan</small><strong>{selected.business_summary || 'Belum dicatat'}</strong></div><div><small>AO pengelola</small><strong>{selected.assigned_name || 'Belum ditugaskan'}</strong></div><div><small>Lokasi / catatan</small><strong>{selected.location_note || 'Belum dicatat'}</strong></div></div>
          {canAddFollowUp && <section className="credit-detail-section"><h3><Phone size={15} />Catat follow-up {selected.rac_result === 'LOLOS' ? 'pipeline' : 'awal'}</h3><form onSubmit={(event) => void submitFollowUp(event)} className="credit-form">
            <div className="credit-form-two"><div className="credit-field"><Label>Metode</Label><select className="credit-select" value={followUp.method} onChange={(event) => setFollowUp({ ...followUp, method: event.target.value })}><option value="TELEPON">Telepon</option><option value="WHATSAPP">WhatsApp</option><option value="KUNJUNGAN">Kunjungan</option><option value="LAINNYA">Lainnya</option></select></div><div className="credit-field"><Label>Tanggal follow-up</Label><Input type="date" value={dateToday} readOnly /></div></div>
            <div className="credit-field"><Label>Hasil follow-up</Label><Textarea rows={2} value={followUp.result} onChange={(event) => setFollowUp({ ...followUp, result: event.target.value })} required /></div>
            <div className="credit-form-two"><div className="credit-field"><Label>Langkah selanjutnya <span>(opsional)</span></Label><Input value={followUp.next_step} onChange={(event) => setFollowUp({ ...followUp, next_step: event.target.value })} /></div><div className="credit-field"><Label>Jadwal berikutnya <span>(akan tampil di Agenda AO)</span></Label><Input type="date" value={followUp.next_follow_up_date} onChange={(event) => setFollowUp({ ...followUp, next_follow_up_date: event.target.value })} /></div></div>
            <Button type="submit" size="sm" disabled={saving}>{saving ? 'Menyimpan…' : 'Simpan follow-up'}</Button>
          </form></section>}
          {!selected.rac_result && canWorkSelected && bootstrap?.permissions.can_decide_rac && <section className="credit-rac-box"><div><strong>RAC singkat</strong><span>Penilaian sementara sebelum prospek masuk pipeline.</span></div><div className="credit-field"><Label>Catatan penilaian <span>(alasan wajib jika tidak lolos)</span></Label><Textarea rows={2} value={racNote} onChange={(event) => setRacNote(event.target.value)} /></div>{selected.follow_ups?.some((entry) => entry.phase === 'SEBELUM_RAC') ? <div className="credit-choice-row"><Button type="button" variant="outline" onClick={() => void chooseRac('TIDAK_LOLOS')} disabled={saving || !racNote.trim()}><X size={15} /> Tidak lolos</Button><Button type="button" onClick={() => void chooseRac('LOLOS')} disabled={saving}><Check size={15} /> Lolos, masukkan pipeline</Button></div> : <p className="credit-inline-help">Catat minimal satu follow-up awal sebelum mengisi RAC.</p>}</section>}
          {selected.rac_result === 'LOLOS' && !selected.final_outcome && canWorkSelected && bootstrap?.permissions.can_finalize_pipeline && <section className="credit-rac-box credit-final-box"><div><strong>Hasil akhir pipeline</strong><span>Catat setelah follow-up pada tahap pipeline.</span></div><div className="credit-field"><Label>Catatan hasil <span>(alasan wajib jika tidak menjadi kredit)</span></Label><Textarea rows={2} value={finalNote} onChange={(event) => setFinalNote(event.target.value)} /></div>{selected.follow_ups?.some((entry) => entry.phase === 'PIPELINE') ? <div className="credit-choice-row"><Button type="button" variant="outline" onClick={() => void chooseFinal('TIDAK_MENJADI_KREDIT')} disabled={saving || !finalNote.trim()}><X size={15} /> Tidak menjadi kredit</Button><Button type="button" onClick={() => void chooseFinal('KREDIT_TERJADI')} disabled={saving}><Check size={15} /> Kredit terjadi</Button></div> : <p className="credit-inline-help">Catat minimal satu follow-up pipeline sebelum mengisi hasil akhir.</p>}</section>}
          {selected.rac_result === 'TIDAK_LOLOS' && <div className="credit-result-note"><CircleAlert size={15} /><span>RAC tidak lolos · {selected.rac_note}</span></div>}
          {selected.final_outcome && <div className="credit-result-note"><Check size={15} /><span>{statusText(selected)}{selected.final_note ? ` · ${selected.final_note}` : ''}</span></div>}
          <section className="credit-detail-section credit-history-section"><h3><CalendarClock size={15} />Riwayat follow-up</h3>{selected.follow_ups?.length ? selected.follow_ups.map((entry) => <div className="credit-followup-entry" key={entry.id}><span className="credit-followup-marker" /><div><strong>{entry.method === 'TELEPON' ? 'Telepon' : entry.method === 'WHATSAPP' ? 'WhatsApp' : entry.method === 'KUNJUNGAN' ? 'Kunjungan' : 'Lainnya'} · {entry.phase === 'PIPELINE' ? 'Pipeline' : 'Sebelum RAC'}</strong><small>{formatDate(entry.follow_up_date)} · Petugas {entry.created_by}</small><p>{entry.result}</p>{entry.next_step && <small>Berikutnya: {entry.next_step}{entry.next_follow_up_date ? ` · ${formatDate(entry.next_follow_up_date)}` : ''}</small>}</div></div>) : <p className="credit-inline-help">Belum ada follow-up tercatat.</p>}</section>
        </div>}
        <DialogFooter><Button variant="outline" onClick={() => setDetailOpen(false)}>Tutup</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  </div>
}
