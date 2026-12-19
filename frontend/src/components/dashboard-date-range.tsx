export type DashboardDatePreset = 'today' | 'week' | 'month' | '30days' | 'year' | 'custom'
export type DashboardDateRange = { start: string; end: string; preset: DashboardDatePreset }

function todayWib() {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date()).map(({ type, value }) => [type, value])) as Record<string, string>
  return `${parts.year}-${parts.month}-${parts.day}`
}

function addDays(value: string, days: number) {
  const [year, month, day] = value.split('-').map(Number)
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10)
}

function dateRangeForPreset(preset: Exclude<DashboardDatePreset, 'custom'>): DashboardDateRange {
  const end = todayWib()
  const [year, month, day] = end.split('-').map(Number)
  let start = end
  if (preset === 'week') {
    const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay()
    start = addDays(end, -((weekday + 6) % 7))
  } else if (preset === 'month') {
    start = `${end.slice(0, 7)}-01`
  } else if (preset === '30days') {
    start = addDays(end, -29)
  } else if (preset === 'year') {
    start = `${year}-01-01`
  }
  return { start, end, preset }
}

export function defaultDashboardDateRange(): DashboardDateRange {
  return dateRangeForPreset('month')
}

export function closingDateForRange(start: string) {
  const [year, month] = start.split('-').map(Number)
  return new Date(Date.UTC(year, month - 1, 0)).toISOString().slice(0, 10)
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
  return { start: value, end, preset: 'custom' }
}

export function changeRangeEnd(value: string, current: DashboardDateRange): DashboardDateRange {
  if (!value) return current
  const start = value.slice(0, 7) === current.start.slice(0, 7)
    ? (current.start <= value ? current.start : value)
    : `${value.slice(0, 7)}-01`
  return { start, end: value, preset: 'custom' }
}
