import { CalendarDays } from 'lucide-react'

export type DashboardDateRange = { start: string; end: string }

function todayWib() {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date()).map(({ type, value }) => [type, value])) as Record<string, string>
  return `${parts.year}-${parts.month}-${parts.day}`
}

function previousDate(value: string) {
  const [year, month, day] = value.split('-').map(Number)
  return new Date(Date.UTC(year, month - 1, day - 1)).toISOString().slice(0, 10)
}

export function defaultDashboardDateRange(): DashboardDateRange {
  const end = previousDate(todayWib())
  return { start: `${end.slice(0, 7)}-01`, end }
}

export function closingDateForRange(end: string) {
  const [year, month] = end.split('-').map(Number)
  return new Date(Date.UTC(year, month - 1, 0)).toISOString().slice(0, 10)
}

function firstDayOfMonth(value: string) {
  return `${value.slice(0, 7)}-01`
}

function lastDayOfMonth(value: string) {
  const [year, month] = value.split('-').map(Number)
  return new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10)
}

export function changeRangeStart(value: string, current: DashboardDateRange): DashboardDateRange {
  if (!value) return current
  const end = value.slice(0, 7) === current.end.slice(0, 7)
    ? (value <= current.end ? current.end : value)
    : lastDayOfMonth(value)
  return { start: value, end }
}

export function changeRangeEnd(value: string, current: DashboardDateRange): DashboardDateRange {
  if (!value) return current
  const start = value.slice(0, 7) === current.start.slice(0, 7)
    ? (current.start <= value ? current.start : value)
    : firstDayOfMonth(value)
  return { start, end: value }
}

export function DashboardDateRangeControls({
  range,
  closingDate,
  onChange,
}: {
  range: DashboardDateRange
  closingDate: string
  onChange: (range: DashboardDateRange) => void
}) {
  return <section className="dashboard-date-range" aria-label="Rentang ringkasan">
    <div className="dashboard-date-range-heading"><CalendarDays size={15} /><span>Rentang data</span><strong>Closing {closingDate.split('-').reverse().join('/')}</strong></div>
    <label><span>Dari tanggal</span><input type="date" value={range.start} onChange={(event) => onChange(changeRangeStart(event.target.value, range))} /></label>
    <label><span>Sampai tanggal</span><input type="date" value={range.end} onChange={(event) => onChange(changeRangeEnd(event.target.value, range))} /></label>
  </section>
}
