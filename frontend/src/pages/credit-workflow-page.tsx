import { useCallback, useEffect, useMemo, useRef, useState, type ComponentType, type FormEvent } from 'react'
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import type { ColumnDef } from '@tanstack/react-table'
import { Icon } from '@iconify/react'
import { ArrowUpRight, Building2, CalendarClock, CalendarDays, Check, CheckCircle2, ChevronLeft, ChevronRight, CircleAlert, ClipboardCheck, FolderKanban, History, LoaderCircle, Phone, Search, UserRound, UserRoundCog, UsersRound, X } from 'lucide-react'
import { toast } from 'sonner'
import { VisitinTable, type DataTableDateRange } from '@/components/data-table'
import { VisitinKpis } from '@/components/visitin-kpis'
import { PageHeader } from '@/components/page-header'
import { creditMenuItems } from '@/components/credit-navigation'
import { FilterMenuSelect } from '@/components/filter-menu-select'
import { CreditFollowUpSheet } from '@/components/credit-follow-up-sheet'
import { CreditCollectionPanel } from '@/components/credit-collection-panel'
import { CreditPipelineProgressPanel } from '@/components/credit-pipeline-progress-panel'
import { PillBadge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'
import { appContext } from '@/lib/app-context'
import { lineMdIcons } from '@/lib/line-md-icons'
import {
  addCreditReferralFollowUp,
  completeCreditSurvey,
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
  startCreditCollection,
  type CreditReferral,
  type CreditFollowUpDraft,
  type CreditFollowUpPhotoDraft,
  type CreditFollowUpInterestStatus,
  type CreditFollowUpAgreementStatus,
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

function formatRupiahInput(value: string) {
  return value.replace(/\B(?=(\d{3})+(?!\d))/g, '.')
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
    item.referral_reason,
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

function formatDateTime(value?: string | null) {
  if (!value) return 'Belum ada'
  const date = new Date(value.replace(' ', 'T'))
  return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(date)
}

function formatActivityTime(value: string) {
  const date = new Date(value.replace(' ', 'T'))
  return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat('id-ID', { hour: '2-digit', minute: '2-digit' }).format(date)
}

function formatActivityDay(value: string) {
  const date = new Date(`${value.slice(0, 10)}T00:00:00`)
  return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }).format(date)
}

type CreditActivityField = { label: string; value: string; tone?: 'success' | 'warning' | 'danger' | 'info' }
type CreditActivityEvent = { key: string; title: string; at: string; actor?: string; detail?: string; summary?: CreditActivityField[]; photos?: Array<{ id: number; file_name: string }>; next?: { plan: string; date?: string } }

function CreditActivityLog({ events, emptyMessage }: { events: CreditActivityEvent[]; emptyMessage: string }) {
  if (!events.length) return <p className="credit-activity-empty">{emptyMessage}</p>
  const groups = new Map<string, CreditActivityEvent[]>()
  for (const event of events) {
    const day = event.at.slice(0, 10)
    if (!groups.has(day)) groups.set(day, [])
    groups.get(day)!.push(event)
  }
  return <div className="credit-activity-groups">
    {Array.from(groups, ([day, entries]) => <section className="credit-activity-group" key={day}>
      <h3>{formatActivityDay(day)}</h3>
      <ol className="credit-activity-list">
        {entries.map((event) => <li key={event.key}>
          <time dateTime={event.at}>{formatActivityTime(event.at)}</time>
          <div className="credit-activity-entry">
            <strong>{event.title}</strong>
            {event.actor && <span className="credit-activity-actor">{event.actor}</span>}
            {event.detail && <p>{event.detail}</p>}
            {event.summary?.length ? <dl className="credit-activity-summary">{event.summary.map((field) => <div key={field.label}><dt>{field.label}</dt><dd>{field.tone ? <PillBadge className="credit-activity-pill" tone={field.tone}>{field.value}</PillBadge> : field.value}</dd></div>)}</dl> : null}
            {event.photos?.length ? <div className="credit-followup-photos"><small>Foto survey</small><div>{event.photos.map((photo) => <a key={photo.id} href={`${basePath}/index.php?url=api/index&action=credit_workflow_followup_photo&photo_id=${photo.id}`} target="_blank" rel="noreferrer" aria-label={`Buka ${photo.file_name}`}><img src={`${basePath}/index.php?url=api/index&action=credit_workflow_followup_photo&photo_id=${photo.id}`} alt={photo.file_name} loading="lazy" /></a>)}</div></div> : null}
            {event.next && <div className="credit-activity-next"><span>Rencana berikutnya</span><PillBadge className="credit-activity-pill" tone="info">{event.next.plan}</PillBadge>{event.next.date && <time>{event.next.date}</time>}</div>}
          </div>
        </li>)}
      </ol>
    </section>)}
  </div>
}

function formatTrackingTime(value?: string | null) {
  return value?.includes('T') || value?.includes(' ') ? formatDateTime(value) : formatDate(value)
}

function formatEstimatedAmount(value: string) {
  return new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(Number(value))
}

function interestStatusText(value?: CreditFollowUpInterestStatus | null) {
  switch (value) {
    case 'BERMINAT': return 'Berminat'
    case 'MEMPERTIMBANGKAN': return 'Masih mempertimbangkan'
    case 'TIDAK_BERMINAT': return 'Tidak berminat'
    case 'BELUM_DIKETAHUI': return 'Belum diketahui'
    default: return 'Belum dicatat'
  }
}

function agreementStatusText(value?: CreditFollowUpAgreementStatus | null) {
  switch (value) {
    case 'SEPAKAT': return 'Sepakat lanjut'
    case 'TIDAK_SEPAKAT': return 'Tidak sepakat lanjut'
    case 'BELUM_DIPUTUSKAN': return 'Belum ada keputusan'
    default: return 'Belum dicatat'
  }
}

function statusText(item: CreditReferral) {
  switch (item.workflow_status) {
    case 'MENUNGGU_PENUGASAN': return 'Menunggu penugasan AO'
    case 'FOLLOW_UP_AWAL': return 'Follow-up awal'
    case 'PENGUMPULAN_BERKAS': return 'Pengumpulan berkas'
    case 'BERKAS_DIREVIEW': return 'Berkas direview'
    case 'SIAP_RAC': return 'Siap dinilai RAC'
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
    PENGUMPULAN_BERKAS: { tone: 'info' as const, icon: <Icon icon={lineMdIcons.folder} /> },
    BERKAS_DIREVIEW: { tone: 'warning' as const, icon: <Icon icon={lineMdIcons.calendar} /> },
    SIAP_RAC: { tone: 'success' as const, icon: <Icon icon={lineMdIcons['briefcase-check-filled']} /> },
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
  const navigate = useNavigate()
  const { referralId } = useParams()
  const [searchParams, setSearchParams] = useSearchParams()
  const isDetailPage = Boolean(referralId)
  const isOverview = pathname === '/credit'
  const isAssignment = pathname.startsWith('/credit/assignment')
  const isPipeline = pathname.startsWith('/credit/pipeline')
  const isAgenda = pathname.startsWith('/credit/agenda')
  const isReferralList = !isOverview && !isAssignment && !isAgenda && !isPipeline && !isDetailPage
  const [bootstrap, setBootstrap] = useState<CreditWorkflowBootstrap | null>(null)
  const bootstrapCache = useRef<CreditWorkflowBootstrap | null>(null)
  const officesLoaded = useRef(false)
  const refreshGeneration = useRef(0)
  const [items, setItems] = useState<CreditReferral[]>([])
  const [pipelineItems, setPipelineItems] = useState<CreditReferral[]>([])
  const [selected, setSelected] = useState<CreditReferral | null>(null)
  const [simulationStatus, setSimulationStatus] = useState<string | null>(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const [detailError, setDetailError] = useState('')
  const [search, setSearch] = useState('')
  const [settledSearch, setSettledSearch] = useState(search)
  const [activeKpiFilter, setActiveKpiFilter] = useState<string | null>(null)
  const [dateRange, setDateRange] = useState<ReferralDateRange | null>(() => referralDateRange('month'))
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [saving, setSaving] = useState(false)
  const [createOpen, setCreateOpen] = useState(false)
  const inputOnly = isReferralList && bootstrap?.permissions.can_input === true && !bootstrap.permissions.can_view_referrals
  const [followUpOpen, setFollowUpOpen] = useState(false)
  const [activityOpen, setActivityOpen] = useState(false)
  const [racDialogOpen, setRacDialogOpen] = useState(false)
  const [closingDialogOpen, setClosingDialogOpen] = useState(false)
  const [collectionOpen, setCollectionOpen] = useState(false)
  const [detailMobileTab, setDetailMobileTab] = useState<'tracking' | 'information'>('tracking')
  useEffect(() => { setDetailMobileTab('tracking'); setSimulationStatus(null) }, [selected?.id])
  const [newProspect, setNewProspect] = useState({ customer_name: '', phone_number: '', kode_kantor: '', referral_reason: '', business_summary: '', location_note: '', estimated_loan_amount: '' })
  const [racNote, setRacNote] = useState('')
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
      } else if (isDetailPage) {
        const initial = bootstrapCache.current ?? await loadCreditWorkflow(basePath)
        if (generation !== refreshGeneration.current) return
        bootstrapCache.current = initial
        setBootstrap(initial)
        setItems([])
        setPipelineItems([])
      } else {
        const bootstrapRequest = bootstrapCache.current ? Promise.resolve(bootstrapCache.current) : loadCreditWorkflow(basePath)
        const initial = await bootstrapRequest
        if (generation !== refreshGeneration.current) return
        bootstrapCache.current = initial
        setBootstrap(initial)
        if (isReferralList && !initial.permissions.can_view_referrals) {
          setItems([])
          setPipelineItems([])
          return
        }
        const listRequest = isAgenda
          ? loadCreditAgenda(basePath)
          : loadCreditReferrals(basePath, isPipeline ? 'pipeline' : 'referrals', searchKey, false)
        const results = await listRequest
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
  }, [basePath, isOverview, isPipeline, isAgenda, isDetailPage, searchKey, shouldEnrichNames])

  useEffect(() => {
    void refresh()
    return () => { refreshGeneration.current += 1 }
  }, [refresh])

  useEffect(() => {
    if (!referralId) return
    let active = true
    setDetailLoading(true)
    setDetailError('')
    setSelected(null)
    void loadCreditReferral(basePath, Number(referralId)).then((detail) => {
      if (!active) return
      setSelected(detail)
      setRacNote(detail.rac_note || '')
    }).catch((error: unknown) => {
      if (active) setDetailError(workflowError(error))
    }).finally(() => {
      if (active) setDetailLoading(false)
    })
    return () => { active = false }
  }, [referralId])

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
    if (!bootstrap?.permissions.can_input) return
    const shouldOpenInput = searchParams.get('new') === '1' || !bootstrap.permissions.can_view_referrals
    if (!shouldOpenInput) return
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
      setRacNote(detail.rac_note || '')
      navigate(`/credit/${detail.rac_result === 'LOLOS' ? 'pipeline' : 'referrals'}/${detail.id}`)
    } catch (error) {
      toast.error('Detail prospek gagal dimuat', { description: workflowError(error) })
    }
  }, [navigate])

  async function reloadDetail() {
    if (!selected) return
    const detail = await loadCreditReferral(basePath, selected.id)
    setSelected(detail)
    if (detail.rac_result === 'LOLOS' && !isPipeline) navigate(`/credit/pipeline/${detail.id}`)
    if (detail.rac_result !== 'LOLOS' && isPipeline) navigate(`/credit/referrals/${detail.id}`)
    await refresh()
  }

  async function submitReferral(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!newProspect.kode_kantor) {
      toast.error('Pilih cabang tujuan terlebih dahulu')
      return
    }
    setSaving(true)
    try {
      await createCreditReferral(basePath, newProspect)
      toast.success('Prospek kredit dicatat')
      setNewProspect({ customer_name: '', phone_number: '', kode_kantor: '', referral_reason: '', business_summary: '', location_note: '', estimated_loan_amount: '' })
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
      if (isDetailPage) {
        const detail = await loadCreditReferral(basePath, item.id)
        setSelected(detail)
      } else {
        await refresh()
      }
    } catch (error) {
      toast.error('Penugasan gagal', { description: workflowError(error) })
    } finally {
      setSaving(false)
    }
  }

  async function submitFollowUp(followUp: CreditFollowUpDraft, photos: CreditFollowUpPhotoDraft[] = []) {
    if (!selected) return
    setSaving(true)
    try {
      await addCreditReferralFollowUp(basePath, { referral_id: selected.id, ...followUp, follow_up_date: dateToday }, photos)
      toast.success('Follow-up disimpan')
      setFollowUpOpen(false)
      await reloadDetail()
    } catch (error) {
      toast.error('Follow-up gagal disimpan', { description: workflowError(error) })
    } finally {
      setSaving(false)
    }
  }

  async function endSurvey() {
    if (!selected) return
    setSaving(true)
    try {
      await completeCreditSurvey(basePath, selected.id)
      toast.success('Fase survei diakhiri', { description: 'Pipeline kredit tetap berjalan.' })
      await reloadDetail()
    } catch (error) {
      toast.error('Fase survei gagal diakhiri', { description: workflowError(error) })
    } finally {
      setSaving(false)
    }
  }

  async function chooseFinal(final_outcome: 'TIDAK_MENJADI_KREDIT') {
    if (!selected) return
    setSaving(true)
    try {
      await finalizeCreditReferral(basePath, { referral_id: selected.id, final_outcome })
      toast.success('Prospek ditutup: tidak menjadi kredit')
      setClosingDialogOpen(false)
      await reloadDetail()
    } catch (error) {
      toast.error('Closing gagal dicatat', { description: workflowError(error) })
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
      setRacDialogOpen(false)
      await reloadDetail()
    } catch (error) {
      toast.error('Hasil RAC gagal disimpan', { description: workflowError(error) })
    } finally {
      setSaving(false)
    }
  }

  async function beginCollection() {
    if (!selected) return
    setSaving(true)
    try {
      setSelected(await startCreditCollection(basePath, selected.id))
      setCollectionOpen(true)
      toast.success('Checklist pengumpulan dibuat dari Master Produk.')
    } catch (error) {
      toast.error('Pengumpulan belum dapat dimulai', { description: workflowError(error) })
    } finally { setSaving(false) }
  }

  const canAssign = bootstrap?.permissions.can_assign === true
  const assignmentTarget = assignmentId === selected?.id
    ? selected
    : items.find((item) => item.id === assignmentId) || pipelineItems.find((item) => item.id === assignmentId) || null
  const canViewPipeline = bootstrap?.permissions.can_view_pipeline === true
  const isAssignedAo = bootstrap?.permissions.is_credit_ao === true && selected?.assigned_to === appContext?.user?.employeeId
  const canWorkSelected = isAssignedAo || appContext?.user?.role === 'developer'
  const canReviewCollection = Boolean(bootstrap?.permissions.can_decide_rac && !bootstrap.permissions.is_credit_ao)
  const canManageReferralStage = canWorkSelected || canReviewCollection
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
    { accessorKey: 'customer_name', id: 'customer', header: 'Prospek', cell: ({ row }) => <button type="button" className="credit-table-prospect" onClick={() => void openDetail(row.original)}><FolderKanban size={17} aria-hidden="true" /><span><strong>{row.original.customer_name}</strong><small>{row.original.business_summary || row.original.referral_reason || 'Kebutuhan belum dicatat'}</small></span></button> },
    { accessorFn: (item) => item.nama_kantor || item.kode_kantor, id: 'branch', header: 'Cabang', filterFn: 'equalsString', meta: { filterVariant: 'select' }, cell: ({ row }) => <span className="credit-table-unit">{row.original.nama_kantor || row.original.kode_kantor}</span> },
    { accessorFn: (item) => statusText(item), id: 'status', header: 'Status', filterFn: 'equalsString', meta: { filterVariant: 'select' }, cell: ({ row }) => <StatusBadge item={row.original} /> },
    { id: 'actions', header: 'Aksi', accessorFn: () => '', enableSorting: false, enableColumnFilter: false, cell: ({ row }) => <Button className="credit-table-open-button" size="icon" variant="outline" aria-label={`Buka detail ${row.original.customer_name}`} onClick={() => void openDetail(row.original)}><ArrowUpRight size={15} /></Button> },
  ] : [
    { accessorFn: (item) => item.updated_at || item.created_at || '', id: 'activity', header: 'Aktivitas', cell: ({ row }) => <span className="credit-table-date"><CalendarDays size={14} />{formatDate(row.original.updated_at || row.original.created_at)}</span> },
    { accessorKey: 'customer_name', id: 'customer', header: 'Prospek', cell: ({ row }) => <button type="button" className="credit-table-prospect" onClick={() => void openDetail(row.original)}><FolderKanban size={17} aria-hidden="true" /><span><strong>{row.original.customer_name}</strong><small>{row.original.business_summary || 'Usaha atau pekerjaan belum dicatat'}</small></span></button> },
    { accessorFn: (item) => item.nama_kantor || item.kode_kantor, id: 'branch', header: 'Cabang', filterFn: 'equalsString', meta: { filterVariant: 'select' }, cell: ({ row }) => <span className="credit-table-unit">{row.original.nama_kantor || row.original.kode_kantor}</span> },
    { accessorKey: 'referrer_name', id: 'referrer', header: 'Penginput', filterFn: 'equalsString', meta: { filterVariant: 'select' }, cell: ({ row }) => <span className="credit-table-person"><UserRound size={14} />{row.original.referrer_name || '—'}</span> },
    { accessorFn: (item) => item.assigned_name || 'Belum ditugaskan', id: 'assigned', header: 'AO pengelola', filterFn: 'equalsString', meta: { filterVariant: 'select' }, cell: ({ row }) => <span className="credit-table-person"><UserRoundCog size={14} />{row.original.assigned_name || 'Belum ditugaskan'}</span> },
    { accessorFn: (item) => statusText(item), id: 'status', header: 'Status', filterFn: 'equalsString', meta: { filterVariant: 'select' }, cell: ({ row }) => <StatusBadge item={row.original} /> },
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
        return <article className="credit-mobile-prospect-card">
          <div className="credit-mobile-prospect-heading">
            <div className="credit-mobile-prospect-copy"><FolderKanban size={17} aria-hidden="true" /><span><strong>{item.customer_name}</strong><small>{item.business_summary || item.referral_reason || 'Kebutuhan belum dicatat'}</small></span></div>
            <Button className="credit-table-open-button" size="icon" variant="outline" aria-label={`Buka detail ${item.customer_name}`} onClick={() => void openDetail(item)}><ArrowUpRight size={15} /></Button>
          </div>
          <div className="credit-mobile-prospect-status"><StatusBadge item={item} /><span className="credit-table-date"><CalendarDays size={14} />{formatDate(item.updated_at || item.created_at)}</span></div>
          <div className="credit-mobile-prospect-fields">
            <div><span>Cabang</span><strong>{item.nama_kantor || item.kode_kantor}</strong></div>
            <div><span>Penginput</span><strong>{item.referrer_name || '—'}</strong></div>
            <div className="credit-mobile-prospect-assigned"><span>AO pengelola</span><strong>{item.assigned_name || 'Belum ditugaskan'}</strong></div>
          </div>
          {canAssignItem && <Button type="button" className="credit-mobile-assignment-trigger" variant="outline" size="sm" onClick={() => void openAssignment(item)}>Pilih AO</Button>}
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
    />
  </>
  const referralList = isAgenda ? (
    <CreditAgendaCalendar items={loading || loadError ? [] : kpiFilteredItems} loading={loading} onOpen={(item) => void openDetail(item)} />
  ) : (
    <section className="credit-prospect-list">
      <div className="credit-table-content">{tableContent}</div>
    </section>
  )
  const assignmentDialog = <Dialog open={assignmentId !== null} onOpenChange={(open) => { if (!open && !saving) setAssignmentId(null) }}>
    <DialogContent className="credit-workflow-dialog credit-assignment-dialog">
      <DialogHeader className="credit-assignment-header">
        <span className="credit-assignment-icon" aria-hidden="true"><UsersRound size={18} /></span>
        <div className="credit-assignment-heading-copy">
          <DialogTitle>Tetapkan AO Kredit</DialogTitle>
          <DialogDescription>{assignmentTarget ? `${assignmentTarget.customer_name} · ${assignmentTarget.nama_kantor || assignmentTarget.kode_kantor}` : 'Pilih AO yang bertanggung jawab menindaklanjuti prospek.'}</DialogDescription>
        </div>
      </DialogHeader>
      <div className="credit-assignment-body">
        <div className="credit-field">
          <Label htmlFor="credit-assignment-ao">AO pengelola</Label>
          {aoLoading
            ? <span className="credit-inline-loading"><LoaderCircle size={14} className="credit-spinner" /> Memuat AO cabang…</span>
            : aoList.length
              ? <FilterMenuSelect id="credit-assignment-ao" value={assignmentAo} onValueChange={setAssignmentAo} ariaLabel="Pilih AO Kredit" placeholder="Pilih AO Kredit" searchable searchPlaceholder="Cari nama AO…" className="credit-select-trigger credit-assignment-select-trigger" options={aoList.map((ao) => ({ value: ao.employee_id, label: ao.full_name }))} />
              : <p className="credit-inline-help">Belum ada AO Kredit aktif di cabang prospek ini.</p>}
        </div>
      </div>
      <div className="credit-assignment-footer">
        <Button type="button" variant="outline" onClick={() => setAssignmentId(null)} disabled={saving}>Batal</Button>
        <Button type="button" onClick={() => assignmentTarget && void submitAssignment(assignmentTarget)} disabled={saving || aoLoading || !assignmentAo || !assignmentTarget}>{saving ? 'Meneruskan…' : 'Teruskan ke AO'}</Button>
      </div>
    </DialogContent>
  </Dialog>

  if (isDetailPage) {
    const preRacFollowUps = selected?.follow_ups?.filter((entry) => entry.phase === 'SEBELUM_RAC') ?? []
    const pipelineFollowUps = selected?.follow_ups?.filter((entry) => entry.phase === 'PIPELINE') ?? []
    const latestPreRacFollowUp = preRacFollowUps[0]
    const selectedAoName = selected?.assigned_name && selected.assigned_name !== selected.assigned_to ? selected.assigned_name : selected?.assigned_to ? 'Nama AO belum tersedia' : 'AO menunggu penugasan'
    const selectedAoDetail = selected?.assigned_to ? `${selectedAoName} (${selected.assigned_to})` : selectedAoName
    const collectionItems = selected?.collection_items ?? []
    const collectionPackage = selected?.collection_package ?? null
    const collectionEligible = Boolean(latestPreRacFollowUp?.interest_status === 'BERMINAT' && latestPreRacFollowUp?.agreement_status === 'SEPAKAT' && latestPreRacFollowUp?.product_name && Number(latestPreRacFollowUp?.requested_amount || selected?.estimated_loan_amount) > 0)
    const pipelineFailedPhase = selected?.pipeline_analysis?.decision === 'TIDAK_LOLOS' ? 'Hasil analisis' : selected?.pipeline_committee?.decision === 'TIDAK_LOLOS' ? 'Hasil komite' : null
    const pipelineFailed = Boolean(pipelineFailedPhase)
    const detailStages = selected ? [
      { title: 'Prospek dicatat', state: 'done', date: selected.created_at, note: `Diinput oleh ${selected.referrer_name || selected.referrer_id}` },
      { title: 'Delegasi ke AO', state: selected.assigned_at ? 'done' : selected.workflow_status === 'MENUNGGU_PENUGASAN' ? 'current' : 'pending', date: selected.assigned_at, note: selected.assigned_name ? `${selected.assigned_by_name ? selected.assigned_by_name === selected.assigned_name ? 'Penugasan otomatis' : `Didelegasikan oleh ${selected.assigned_by_name}` : 'Ditugaskan oleh sistem'} · AO penerima: ${selected.assigned_name}` : 'Menunggu AO ditetapkan' },
      { title: 'Follow-up oleh AO', state: collectionEligible || collectionPackage || selected.rac_result ? 'done' : selected.assigned_to ? 'current' : 'pending', date: latestPreRacFollowUp?.follow_up_date, note: `${preRacFollowUps.length} follow-up · ${latestPreRacFollowUp?.interest_status === 'BERMINAT' && latestPreRacFollowUp?.product_name && latestPreRacFollowUp?.agreement_status === 'SEPAKAT' ? 'minat, produk, dan keputusan tercatat' : 'lengkapi minat, produk, dan keputusan sepakat'}` },
      { title: 'Pengumpulan berkas', state: collectionPackage?.submitted_at || collectionPackage?.approved_at ? 'done' : collectionPackage || collectionEligible ? 'current' : 'pending', date: collectionPackage?.submitted_at || collectionPackage?.approved_at, note: collectionPackage?.submitted_at || collectionPackage?.approved_at ? `${collectionPackage.product_name} · paket diserahkan untuk validasi` : collectionPackage ? `${collectionItems.filter((item) => ['DITERIMA', 'VALID', 'TIDAK_BERLAKU'].includes(item.item_status)).length} dari ${collectionItems.filter((item) => Boolean(Number(item.is_required))).length} persyaratan wajib diterima` : collectionEligible ? 'Minat, produk, keputusan, dan kebutuhan kredit tercatat' : 'Menunggu hasil follow-up yang memenuhi syarat' },
      { title: 'Validasi berkas', state: collectionPackage?.approved_at ? 'done' : collectionPackage?.submitted_at ? 'current' : 'pending', date: collectionPackage?.approved_at || collectionPackage?.submitted_at, note: collectionPackage?.approved_at ? `${collectionPackage.product_name} · paket disetujui` : collectionPackage?.submitted_at ? `${collectionItems.filter((item) => ['VALID', 'TIDAK_BERLAKU'].includes(item.item_status)).length} dari ${collectionItems.length} item divalidasi` : 'Menunggu AO mengirim paket untuk divalidasi' },
      { title: 'Keputusan RAC', state: selected.rac_result ? selected.rac_result === 'LOLOS' ? 'done' : 'rejected' : collectionPackage?.approved_at ? 'current' : 'pending', date: selected.rac_at, note: selected.rac_result ? `${selected.rac_result === 'LOLOS' ? 'Lolos' : 'Tidak lolos'}${selected.rac_note ? ` · ${selected.rac_note}` : ''}` : collectionPackage?.approved_at ? 'Paket lengkap dan siap dinilai' : 'Menunggu paket berkas disetujui' },
      { title: 'Pipeline kredit', state: selected.rac_result === 'TIDAK_LOLOS' ? 'skipped' : pipelineFailed ? 'rejected' : selected.final_outcome ? 'done' : selected.rac_result === 'LOLOS' ? 'current' : 'pending', date: pipelineFailed ? selected.pipeline_analysis?.decided_at || selected.pipeline_committee?.decided_at : selected.rac_result === 'LOLOS' ? selected.rac_at : null, note: selected.rac_result === 'TIDAK_LOLOS' ? 'Tidak dilanjutkan karena RAC tidak lolos' : pipelineFailed ? `Proses dihentikan di ${pipelineFailedPhase} karena tidak lolos` : `${pipelineFollowUps.length} tindak lanjut · ${Number(Boolean(selected.survey_completed_at)) + Number(Boolean(selected.pipeline_analysis)) + Number(Boolean(selected.pipeline_committee))} dari 3 subfase selesai` },
      { title: 'Closing', state: pipelineFailed || selected.rac_result === 'TIDAK_LOLOS' ? 'skipped' : selected.final_outcome ? 'done' : selected.pipeline_committee?.decision === 'LOLOS' ? 'current' : 'pending', date: selected.finalized_at, note: pipelineFailed ? `Prospek berhenti di ${pipelineFailedPhase}` : selected.final_outcome ? statusText(selected) : selected.rac_result === 'TIDAK_LOLOS' ? 'Prospek berhenti di tahap RAC' : selected.realization_mode === 'UJI_COBA' && simulationStatus ? simulationStatus === 'SIMULATED_MATCH' ? 'Simulasi: realisasi cocok. Prospek tetap terbuka.' : simulationStatus === 'SIMULATED_ERROR' ? 'Simulasi: API gagal. Prospek tetap terbuka.' : 'Simulasi: realisasi tidak ditemukan. Prospek tetap terbuka.' : selected.pipeline_committee?.decision === 'LOLOS' ? selected.realization_account_no ? 'Menunggu sistem menemukan realisasi dari nomor rekening' : 'Menunggu AO mencatat nomor rekening kredit' : 'Menunggu hasil komite' },
    ] as const : []
    const activityEvents: CreditActivityEvent[] = []
    const followUpEvents: CreditActivityEvent[] = []
    if (selected) {
      activityEvents.push({ key: 'created', title: 'Prospek dicatat', at: selected.created_at, actor: `Oleh ${selected.referrer_name || selected.referrer_id}` })
      if (selected.assigned_at) activityEvents.push({ key: 'assigned', title: 'AO ditetapkan', at: selected.assigned_at, actor: selected.assigned_by_name === selected.assigned_name ? 'Penugasan otomatis' : selected.assigned_by_name ? `Oleh ${selected.assigned_by_name}` : undefined, detail: selected.assigned_name ? `AO penerima: ${selected.assigned_name}` : undefined })
      for (const entry of selected.follow_ups ?? []) {
        const method = entry.method === 'TELEPON' ? 'Telepon' : entry.method === 'WHATSAPP' ? 'WhatsApp' : entry.method === 'KUNJUNGAN' ? 'Kunjungan' : 'Lainnya'
        const summary = [
          entry.pipeline_issue ? { label: 'Kendala', value: entry.pipeline_issue, tone: 'warning' } : null,
          entry.interest_status ? { label: 'Minat', value: interestStatusText(entry.interest_status), tone: entry.interest_status === 'BERMINAT' ? 'success' : entry.interest_status === 'TIDAK_BERMINAT' ? 'danger' : 'warning' } : null,
          entry.product_name ? { label: 'Produk', value: entry.product_name } : null,
          entry.agreement_status ? { label: 'Keputusan', value: agreementStatusText(entry.agreement_status), tone: entry.agreement_status === 'SEPAKAT' ? 'success' : entry.agreement_status === 'TIDAK_SEPAKAT' ? 'danger' : 'warning' } : null,
          entry.requested_amount ? { label: 'Plafond', value: formatEstimatedAmount(entry.requested_amount), tone: 'info' } : null,
        ].filter((field): field is CreditActivityField => field !== null)
        followUpEvents.push({
          key: `follow-up-${entry.id}`,
          title: `Follow-up ${entry.phase === 'PIPELINE' ? 'pipeline' : 'awal'} · ${method}`,
          at: entry.created_at || entry.follow_up_date,
          actor: entry.created_by_name ? `Oleh ${entry.created_by_name}` : undefined,
          detail: entry.result,
          summary,
          photos: entry.photos || [],
          next: entry.next_step ? { plan: entry.next_step, date: entry.next_follow_up_date ? formatDate(entry.next_follow_up_date) : undefined } : undefined,
        })
      }
      if (selected.rac_at) activityEvents.push({ key: 'rac', title: selected.rac_result === 'LOLOS' ? 'RAC lolos' : 'RAC tidak lolos', at: selected.rac_at, detail: selected.rac_note || undefined })
      if (selected.survey_completed_at) activityEvents.push({ key: 'survey-completed', title: 'Fase survei diakhiri', at: selected.survey_completed_at, detail: selected.survey_completed_by ? `Oleh ${selected.survey_completed_by} · pipeline kredit tetap berjalan` : 'Pipeline kredit tetap berjalan' })
      if (selected.pipeline_analysis) activityEvents.push({ key: 'pipeline-analysis', title: 'Keputusan hasil analisis', at: selected.pipeline_analysis.decided_at, actor: selected.pipeline_analysis.decided_by_name ? `Oleh ${selected.pipeline_analysis.decided_by_name}` : undefined, detail: selected.pipeline_analysis.decision === 'LOLOS' ? 'Lolos' : 'Tidak lolos' })
      if (selected.pipeline_committee) activityEvents.push({ key: 'pipeline-committee', title: 'Keputusan hasil komite', at: selected.pipeline_committee.decided_at, actor: selected.pipeline_committee.decided_by_name ? `Oleh ${selected.pipeline_committee.decided_by_name}` : undefined, detail: selected.pipeline_committee.decision === 'LOLOS' ? 'Lolos' : 'Tidak lolos' })
      const collection = selected.collection_package
      if (collection?.submitted_at) activityEvents.push({ key: 'collection-submitted', title: 'Paket berkas dikirim untuk review', at: collection.submitted_at, actor: collection.submitted_by_name ? `Oleh ${collection.submitted_by_name}` : undefined, detail: `${collection.product_name}${collection.requested_amount ? ` · ${formatEstimatedAmount(collection.requested_amount)}` : ''}` })
      if (collection?.returned_at) activityEvents.push({ key: 'collection-returned', title: 'Paket berkas dikembalikan', at: collection.returned_at, detail: collection.return_note || undefined })
      for (const item of selected.collection_items ?? []) {
        if (item.reviewed_at) activityEvents.push({ key: `collection-item-${item.id}`, title: `Persyaratan ${item.item_status === 'VALID' ? 'dinyatakan valid' : item.item_status === 'TIDAK_BERLAKU' ? 'ditandai tidak berlaku' : 'perlu diperbaiki'}`, at: item.reviewed_at, actor: item.reviewed_by_name ? `Oleh ${item.reviewed_by_name}` : undefined, detail: `${item.requirement_name}${item.review_note ? ` · ${item.review_note}` : ''}` })
      }
      if (collection?.approved_at) activityEvents.push({ key: 'collection-approved', title: 'Paket berkas disetujui', at: collection.approved_at, actor: collection.approved_by_name ? `Oleh ${collection.approved_by_name}` : undefined, detail: `${collection.product_name} · siap dinilai RAC` })
      if (selected.finalized_at) activityEvents.push({ key: 'closing', title: `Closing · ${statusText(selected)}`, at: selected.finalized_at })
      activityEvents.sort((a, b) => b.at.localeCompare(a.at))
      followUpEvents.sort((a, b) => b.at.localeCompare(a.at))
    }
    const latestFollowUp = selected?.follow_ups?.[0]
    const followUpInitialValue: CreditFollowUpDraft = {
      method: 'TELEPON',
      interest_status: latestFollowUp?.interest_status || 'BELUM_DIKETAHUI',
      product_name: latestFollowUp?.product_name || '',
      agreement_status: latestFollowUp?.agreement_status || 'BELUM_DIPUTUSKAN',
      requested_amount: latestFollowUp?.requested_amount || selected?.estimated_loan_amount || '',
      result: '',
      next_step: '',
      next_follow_up_date: '',
      pipeline_issue: '',
    }
    return <div className="page-stack credit-workflow-page credit-detail-page">
      <PageHeader className="credit-workflow-header credit-detail-header" title="Detail prospek" actions={selected && !detailLoading ? <div className="credit-record-heading-actions">
        <Button type="button" variant="outline" onClick={() => setActivityOpen(true)}><History size={15} />Aktivitas</Button>
        {canAddFollowUp && <Button type="button" onClick={() => setFollowUpOpen(true)}><Phone size={15} />Catat follow-up</Button>}
      </div> : undefined} />
      {detailLoading && <div className="credit-detail-page-state"><LoaderCircle size={17} className="credit-spinner" />Memuat detail prospek…</div>}
      {detailError && <div className="credit-list-state credit-list-error" role="alert"><CircleAlert size={18} /><span>{detailError}</span><Button variant="outline" size="sm" onClick={() => navigate(isPipeline ? '/credit/pipeline' : '/credit/referrals')}>Kembali</Button></div>}
      {selected && !detailLoading && <>
        <article className="credit-record">
        <div className="credit-record-tabs" role="group" aria-label="Tampilan detail prospek">
          <Button type="button" variant={detailMobileTab === 'tracking' ? 'default' : 'ghost'} aria-pressed={detailMobileTab === 'tracking'} onClick={() => setDetailMobileTab('tracking')}>Tracking</Button>
          <Button type="button" variant={detailMobileTab === 'information' ? 'default' : 'ghost'} aria-pressed={detailMobileTab === 'information'} onClick={() => setDetailMobileTab('information')}>Informasi</Button>
        </div>
        <div className="credit-record-body" data-mobile-tab={detailMobileTab}>
          <section className="credit-record-progress" aria-label="Tracking prospek">
            <div className="credit-record-section-title"><h2>Tracking prospek</h2></div>
            <ol className="credit-record-timeline">
              <li className="credit-record-step credit-record-mobile-summary-step">
                <span className="credit-record-step-marker credit-record-mobile-summary-icon" aria-hidden="true"><UserRound size={15} /></span>
                <div className="credit-record-step-body credit-record-mobile-summary-copy">
                  <strong>{selected.customer_name}</strong>
                  <p><span>{selectedAoDetail}</span><span aria-hidden="true">·</span><span>{latestPreRacFollowUp?.requested_amount || selected.estimated_loan_amount ? formatEstimatedAmount(latestPreRacFollowUp?.requested_amount || selected.estimated_loan_amount || '0') : 'Plafon belum dicatat'}</span></p>
                </div>
              </li>
              {detailStages.map((stage, index) => <li key={stage.title} className={`credit-record-step is-${stage.state}`}>
              <span className="credit-record-step-marker" aria-hidden="true">{stage.state === 'done' ? <Check size={14} /> : stage.state === 'rejected' ? <X size={14} /> : index + 1}</span>
              <div className="credit-record-step-body"><div><strong>{stage.title}</strong></div><p>{stage.note}</p>{stage.date && <time dateTime={stage.date}>{formatTrackingTime(stage.date)}</time>}{stage.title === 'Delegasi ke AO' && canAssign && selected.workflow_status === 'MENUNGGU_PENUGASAN' && <Button type="button" size="sm" className="credit-record-step-action" onClick={() => void openAssignment(selected)}><UsersRound size={14} />Tetapkan AO</Button>}{stage.title === 'Pengumpulan berkas' && ((collectionPackage && canWorkSelected) || (!collectionPackage && selected.assigned_to && collectionEligible && canWorkSelected)) && <Button type="button" size="sm" className="credit-record-step-action" disabled={saving} onClick={() => collectionPackage ? setCollectionOpen(true) : void beginCollection()}>{collectionPackage ? collectionPackage.submitted_at || collectionPackage.approved_at ? 'Lihat berkas' : 'Kelola berkas' : 'Mulai kumpulkan berkas'}<FolderKanban size={14} /></Button>}{stage.title === 'Validasi berkas' && collectionPackage && (collectionPackage.submitted_at || collectionPackage.approved_at) && canReviewCollection && <Button type="button" size="sm" className="credit-record-step-action" onClick={() => setCollectionOpen(true)}>{collectionPackage.approved_at ? 'Lihat hasil validasi' : 'Validasi berkas'}<ClipboardCheck size={14} /></Button>}{stage.title === 'Keputusan RAC' && !selected.rac_result && collectionPackage?.approved_at && canManageReferralStage && bootstrap?.permissions.can_decide_rac && <Button type="button" size="sm" className="credit-record-step-action" onClick={() => setRacDialogOpen(true)}><ClipboardCheck size={14} />Mulai penilaian RAC</Button>}{stage.title === 'Pipeline kredit' && selected.rac_result === 'LOLOS' && <CreditPipelineProgressPanel referralId={selected.id} surveyCompletedAt={selected.survey_completed_at} surveyFollowUpCount={pipelineFollowUps.length} analysis={selected.pipeline_analysis ?? null} committee={selected.pipeline_committee ?? null} realizationAccountNo={selected.realization_account_no ?? null} realizationCheckedAt={selected.realization_checked_at ?? null} realizationMatch={selected.realization_match ?? null} realizationMode={selected.realization_mode} finalOutcome={selected.final_outcome} canCompleteSurvey={canAddFollowUp} surveySaving={saving} canDecide={bootstrap?.permissions.can_decide_pipeline === true} canManageRealization={canWorkSelected && bootstrap?.permissions.can_pipeline_follow_up === true && !selected.final_outcome} basePath={basePath} onAddFollowUp={() => setFollowUpOpen(true)} onCompleteSurvey={() => void endSurvey()} onUpdated={reloadDetail} onSimulationComplete={setSimulationStatus} />}{stage.title === 'Closing' && selected.realization_mode !== 'UJI_COBA' && selected.pipeline_committee?.decision === 'LOLOS' && !selected.final_outcome && canWorkSelected && bootstrap?.permissions.can_finalize_pipeline === true && <Button type="button" size="sm" className="credit-record-step-action" onClick={() => setClosingDialogOpen(true)}><CheckCircle2 size={14} />Tandai tidak menjadi kredit</Button>}</div>
            </li>)}
            </ol>
          </section>
          <div className="credit-record-content">
            <section className="credit-record-section">
              <div className="credit-record-section-title"><h2>Informasi prospek</h2></div>
              <dl className="credit-record-info">
                <div><dt>Nama calon debitur</dt><dd>{selected.customer_name}</dd></div>
                <div><dt>Cabang tujuan</dt><dd>{selected.nama_kantor || selected.kode_kantor}</dd></div>
                <div><dt>AO pengelola</dt><dd>{selectedAoDetail}</dd></div>
                <div><dt>Nomor HP / WhatsApp</dt><dd>{selected.phone_number}</dd></div>
                <div><dt>Plafond kebutuhan</dt><dd>{latestPreRacFollowUp?.requested_amount || selected.estimated_loan_amount ? formatEstimatedAmount(latestPreRacFollowUp?.requested_amount || selected.estimated_loan_amount || '0') : 'Belum dicatat'}</dd></div>
                <div><dt>Minat terakhir</dt><dd>{interestStatusText(latestFollowUp?.interest_status)}</dd></div>
                <div><dt>Produk yang dibahas</dt><dd>{latestFollowUp?.product_name || 'Belum dicatat'}</dd></div>
                <div><dt>Keputusan calon debitur</dt><dd>{agreementStatusText(latestFollowUp?.agreement_status)}</dd></div>
                <div><dt>Kebutuhan atau alasan referal</dt><dd>{selected.referral_reason || 'Belum dicatat'}</dd></div>
                <div><dt>Usaha atau pekerjaan</dt><dd>{selected.business_summary || 'Belum dicatat'}</dd></div>
                <div><dt>Lokasi singkat</dt><dd>{selected.location_note || 'Belum dicatat'}</dd></div>
                <div><dt>Penginput</dt><dd>{selected.referrer_name || selected.referrer_id}{selected.referrer_branch_name ? ` · ${selected.referrer_branch_name}` : ''}</dd></div>
              </dl>
            </section>
            {selected.collection_package && <CreditCollectionPanel referralId={selected.id} items={collectionItems} pack={selected.collection_package} canWork={canWorkSelected} canReview={canReviewCollection} open={collectionOpen} onOpenChange={setCollectionOpen} onUpdated={reloadDetail} />}
          </div>
        </div>
      </article></>}
      <Sheet open={activityOpen} onOpenChange={setActivityOpen}>
        <SheetContent side="right" className="credit-activity-sheet">
          <SheetHeader className="credit-activity-sheet-header">
            <SheetTitle>Riwayat prospek</SheetTitle>
            <SheetDescription>{selected?.customer_name || 'Prospek'}</SheetDescription>
          </SheetHeader>
          <Tabs defaultValue="activity" className="credit-activity-tabs">
            <TabsList variant="line" className="credit-activity-tabs-list" aria-label="Jenis riwayat prospek">
              <TabsTrigger value="activity">Aktivitas</TabsTrigger>
              <TabsTrigger value="followups">Follow-up AO</TabsTrigger>
            </TabsList>
            <TabsContent value="activity"><CreditActivityLog events={activityEvents} emptyMessage="Belum ada aktivitas tercatat." /></TabsContent>
            <TabsContent value="followups"><CreditActivityLog events={followUpEvents} emptyMessage="Belum ada follow-up AO tercatat." /></TabsContent>
          </Tabs>
        </SheetContent>
      </Sheet>
      {assignmentDialog}
      <Dialog open={racDialogOpen} onOpenChange={(open) => { if (!saving) setRacDialogOpen(open) }}>
        <DialogContent className="credit-workflow-dialog credit-rac-dialog">
          <DialogHeader>
            <DialogTitle>Keputusan RAC</DialogTitle>
            <DialogDescription>{selected?.customer_name || 'Prospek'} · Paket berkas telah disetujui dan siap dinilai.</DialogDescription>
          </DialogHeader>
          <div className="credit-rac-dialog-body">
            <div className="credit-field"><Label htmlFor="credit-rac-note">Catatan penilaian <span>(wajib jika tidak lolos)</span></Label><Textarea id="credit-rac-note" rows={4} value={racNote} onChange={(event) => setRacNote(event.target.value)} placeholder="Tuliskan pertimbangan keputusan RAC" /></div>
          </div>
          <DialogFooter className="credit-rac-dialog-footer">
            <Button type="button" variant="outline" onClick={() => void chooseRac('TIDAK_LOLOS')} disabled={saving || !racNote.trim()}><X size={15} />Tidak lolos</Button>
            <Button type="button" onClick={() => void chooseRac('LOLOS')} disabled={saving}>{saving ? <LoaderCircle size={15} className="animate-spin" /> : <Check size={15} />}Lolos RAC</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={closingDialogOpen} onOpenChange={(open) => { if (!saving) setClosingDialogOpen(open) }}>
        <DialogContent className="credit-workflow-dialog credit-rac-dialog">
          <DialogHeader><DialogTitle>Tutup prospek</DialogTitle><DialogDescription>{selected?.customer_name || 'Prospek'} · gunakan jika proses tidak menjadi kredit. Jika realisasi ditemukan, sistem akan menutupnya otomatis.</DialogDescription></DialogHeader>
          <DialogFooter className="credit-rac-dialog-footer">
            <Button type="button" variant="outline" onClick={() => void chooseFinal('TIDAK_MENJADI_KREDIT')} disabled={saving}>{saving ? <LoaderCircle size={15} className="animate-spin" /> : <X size={15} />}Tidak menjadi kredit</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <CreditFollowUpSheet open={followUpOpen} onOpenChange={setFollowUpOpen} customerName={selected?.customer_name || 'Prospek'} phaseLabel={selected?.rac_result === 'LOLOS' ? 'Pipeline kredit' : 'Follow-up awal'} isPipeline={selected?.rac_result === 'LOLOS'} followUpNumber={(selected?.follow_ups?.length ?? 0) + 1} initialValue={followUpInitialValue} saving={saving} onSubmit={submitFollowUp} />
    </div>
  }

  return <div className={`page-stack credit-workflow-page${inputOnly ? ' credit-input-only-page' : ''}`}>
    {inputOnly ? <>
      <PageHeader className="credit-workflow-header" title="Input Prospek" description="Catat calon debitur agar dapat ditindaklanjuti oleh tim Kredit." />
      {!createOpen && <section className="credit-input-only-prompt">
        <span className="credit-overview-icon"><ClipboardCheck size={18} /></span>
        <div><strong>Catat prospek baru</strong><p>Daftar referral dan ringkasan Kredit tidak tersedia pada akses ini.</p></div>
        <Button type="button" onClick={() => setCreateOpen(true)}>Input prospek</Button>
      </section>}
    </> : <>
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
    </>}

    <Dialog open={createOpen} onOpenChange={setCreateOpen}>
      <DialogContent className="credit-workflow-dialog credit-create-prospect-dialog">
        <DialogHeader><DialogTitle>Tambah prospek reguler</DialogTitle><DialogDescription>Catat informasi awal calon debitur. Nama penginput dan waktu input tercatat otomatis.</DialogDescription></DialogHeader>
        <form onSubmit={(event) => void submitReferral(event)} className="credit-form credit-create-form">
          <div className="credit-form-section-heading"><strong>Informasi calon debitur</strong><span>Data dasar untuk membantu AO memulai tindak lanjut.</span></div>
          <div className="credit-create-grid">
            <div className="credit-field"><Label htmlFor="credit-customer-name">Nama calon debitur <span className="credit-create-required" aria-hidden="true">*</span></Label><Input id="credit-customer-name" value={newProspect.customer_name} onChange={(event) => setNewProspect({ ...newProspect, customer_name: event.target.value })} autoComplete="name" required /></div>
            <div className="credit-field"><Label htmlFor="credit-customer-phone">Nomor HP / WhatsApp <span className="credit-create-required" aria-hidden="true">*</span></Label><Input id="credit-customer-phone" value={newProspect.phone_number} onChange={(event) => setNewProspect({ ...newProspect, phone_number: event.target.value })} inputMode="tel" autoComplete="tel" required /></div>
            <div className="credit-field credit-create-span-two"><Label htmlFor="credit-customer-office">Cabang tujuan <span className="credit-create-required" aria-hidden="true">*</span></Label><FilterMenuSelect id="credit-customer-office" value={newProspect.kode_kantor} onValueChange={(kode_kantor) => setNewProspect({ ...newProspect, kode_kantor })} ariaLabel="Pilih cabang calon debitur" placeholder="Pilih cabang calon debitur" searchable searchPlaceholder="Cari nama atau kode cabang…" className="credit-select-trigger" contentClassName="credit-office-select-content" options={(bootstrap?.offices.filter((office) => office.kode_kantor !== '000') ?? []).map((office) => ({ value: office.kode_kantor, label: `${office.nama_kantor} · ${office.kode_kantor}` }))} /></div>
          </div>
          <div className="credit-form-section-heading credit-create-needs-heading"><strong>Kebutuhan kredit</strong><span>Perkiraan boleh diisi jika sudah diketahui.</span></div>
          <div className="credit-create-grid">
            <div className="credit-field credit-create-span-two"><Label htmlFor="credit-referral-reason">Alasan atau kebutuhan calon debitur <span className="credit-create-required" aria-hidden="true">*</span></Label><Textarea id="credit-referral-reason" rows={3} maxLength={500} value={newProspect.referral_reason} onChange={(event) => setNewProspect({ ...newProspect, referral_reason: event.target.value })} placeholder="Contoh: pemilik toko mencari tambahan modal untuk stok." required /><small>Tulis singkat agar AO tahu alasan untuk menindaklanjuti.</small></div>
            <div className="credit-field"><Label htmlFor="credit-business">Usaha atau pekerjaan <span className="credit-create-optional">(Opsional)</span></Label><Input id="credit-business" value={newProspect.business_summary} onChange={(event) => setNewProspect({ ...newProspect, business_summary: event.target.value })} placeholder="Contoh: toko bahan bangunan" /></div>
            <div className="credit-field"><Label htmlFor="credit-location">Lokasi singkat <span className="credit-create-optional">(Opsional)</span></Label><Input id="credit-location" value={newProspect.location_note} onChange={(event) => setNewProspect({ ...newProspect, location_note: event.target.value })} placeholder="Desa atau kecamatan" /></div>
            <div className="credit-field"><Label htmlFor="credit-estimated-loan-amount">Perkiraan kebutuhan kredit <span className="credit-create-optional">(Opsional)</span></Label><Input id="credit-estimated-loan-amount" inputMode="numeric" value={formatRupiahInput(newProspect.estimated_loan_amount)} onChange={(event) => setNewProspect({ ...newProspect, estimated_loan_amount: event.target.value.replace(/\D/g, '') })} placeholder="Contoh: 50.000.000" /><small>Dalam rupiah, isi jika sudah tahu.</small></div>
          </div>
          <DialogFooter><Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>Batal</Button><Button type="submit" disabled={saving || !bootstrap?.permissions.can_input}>{saving ? 'Menyimpan…' : 'Simpan prospek'}</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
    {assignmentDialog}

  </div>
}
