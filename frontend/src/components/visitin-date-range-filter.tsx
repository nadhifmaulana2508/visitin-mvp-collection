import { useEffect, useState, type ReactNode } from 'react'
import { CalendarDays, Check, ChevronDown } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'

export type VisitinDateRange = { preset: 'today' | 'week' | 'month' | '30days' | 'year' | 'custom'; from: string; to: string } | null

function localDateString(date: Date) {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}`
}

export function visitinDateRangeForPreset(preset: NonNullable<VisitinDateRange>['preset'], now = new Date()): VisitinDateRange {
  const todayParts = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now)
  const today = `${todayParts.find((part) => part.type === 'year')?.value}-${todayParts.find((part) => part.type === 'month')?.value}-${todayParts.find((part) => part.type === 'day')?.value}`
  const [year, month, day] = today.split('-').map(Number)
  const start = new Date(Date.UTC(year, month - 1, day))
  if (preset === 'today') return { preset, from: today, to: today }
  if (preset === 'week') start.setUTCDate(start.getUTCDate() - ((start.getUTCDay() + 6) % 7))
  if (preset === 'month') start.setUTCDate(1)
  if (preset === '30days') start.setUTCDate(start.getUTCDate() - 29)
  if (preset === 'year') start.setUTCMonth(0, 1)
  return { preset, from: localDateString(start), to: today }
}

export function VisitinDateRangeFilter({ value, onChange, showAllDates = true, customMeta }: {
  value: VisitinDateRange
  onChange: (range: VisitinDateRange) => void
  showAllDates?: boolean
  customMeta?: (from: string) => ReactNode
}) {
  const [open, setOpen] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [customFrom, setCustomFrom] = useState(value?.preset === 'custom' ? value.from : '')
  const [customTo, setCustomTo] = useState(value?.preset === 'custom' ? value.to : '')
  const monthLabel = new Intl.DateTimeFormat('id-ID', { month: 'long', timeZone: 'Asia/Jakarta' }).format(new Date())
  const presets = [{ id: 'today', label: 'Hari ini' }, { id: 'week', label: 'Minggu ini' }, { id: 'month', label: monthLabel }, { id: '30days', label: '30 hari' }, { id: 'year', label: 'Tahun ini' }] as const
  const activeLabel = !value ? 'Semua tanggal' : value.preset === 'custom' ? 'Custom' : presets.find((preset) => preset.id === value.preset)?.label ?? 'Semua tanggal'
  const customMetaContent = customMeta?.(customFrom || value?.from || '')

  function updatePopoverOpen(open: boolean, mobile = false) {
    if (mobile) setMobileOpen(open)
    else setOpen(open)
    if (open && value) {
      setCustomFrom(value.from)
      setCustomTo(value.to)
    }
  }

  useEffect(() => {
    if (value?.preset === 'custom') {
      setCustomFrom(value.from)
      setCustomTo(value.to)
    }
  }, [value?.from, value?.preset, value?.to])

  return <div className="data-table-date-controls" aria-label="Filter rentang tanggal">
    {showAllDates && <button type="button" className="data-table-date-preset" aria-pressed={!value} onClick={() => onChange(null)}>Semua tanggal</button>}
    {presets.map((preset) => <button type="button" key={preset.id} className="data-table-date-preset" aria-pressed={value?.preset === preset.id} onClick={() => onChange(visitinDateRangeForPreset(preset.id))}>{preset.label}</button>)}
    <Popover open={open} onOpenChange={(nextOpen) => updatePopoverOpen(nextOpen)}>
      <PopoverTrigger asChild><Button type="button" variant="outline" className={`data-table-date-filter${value?.preset === 'custom' ? ' is-active' : ''}`}><CalendarDays size={14} /><span>Custom</span><ChevronDown size={13} /></Button></PopoverTrigger>
      <PopoverContent align="end" className="data-table-date-popover ring-0">
        <div className="data-table-date-popover-heading">
          <strong className="data-table-date-popover-title">Rentang tanggal</strong>
          {customMetaContent && <span className="data-table-date-popover-meta">{customMetaContent}</span>}
        </div>
        <div className="data-table-date-custom">
          <label>Dari<Input type="date" value={customFrom} onChange={(event) => setCustomFrom(event.target.value)} aria-label="Tanggal mulai" /></label>
          <label>Sampai<Input type="date" value={customTo} min={customFrom || undefined} onChange={(event) => setCustomTo(event.target.value)} aria-label="Tanggal akhir" /></label>
          <Button type="button" size="sm" disabled={!customFrom || !customTo || customTo < customFrom} onClick={() => { onChange({ preset: 'custom', from: customFrom, to: customTo }); setOpen(false) }}>Terapkan</Button>
        </div>
      </PopoverContent>
    </Popover>
    <Popover open={mobileOpen} onOpenChange={(nextOpen) => updatePopoverOpen(nextOpen, true)}>
      <PopoverTrigger asChild><Button type="button" variant="outline" className="data-table-mobile-date-trigger"><CalendarDays size={15} /><span>{activeLabel}</span><ChevronDown size={14} /></Button></PopoverTrigger>
      <PopoverContent align="end" className="data-table-mobile-date-popover ring-0">
        <div className="data-table-date-popover-heading">
          <strong className="data-table-date-popover-title">Filter tanggal</strong>
          {customMetaContent && <span className="data-table-date-popover-meta">{customMetaContent}</span>}
        </div>
        {showAllDates && <button type="button" className="data-table-mobile-date-option" aria-pressed={!value} onClick={() => { onChange(null); setMobileOpen(false) }}><span>Semua tanggal</span>{!value && <Check size={15} />}</button>}
        {presets.map((preset) => <button type="button" key={preset.id} className="data-table-mobile-date-option" aria-pressed={value?.preset === preset.id} onClick={() => { onChange(visitinDateRangeForPreset(preset.id)); setMobileOpen(false) }}><span>{preset.label}</span>{value?.preset === preset.id && <Check size={15} />}</button>)}
        <div className="data-table-mobile-date-custom">
          <span>Tanggal khusus</span>
          <div className="data-table-date-custom">
            <label>Dari<Input type="date" value={customFrom} onChange={(event) => setCustomFrom(event.target.value)} aria-label="Tanggal mulai" /></label>
            <label>Sampai<Input type="date" value={customTo} min={customFrom || undefined} onChange={(event) => setCustomTo(event.target.value)} aria-label="Tanggal akhir" /></label>
            <Button type="button" size="sm" disabled={!customFrom || !customTo || customTo < customFrom} onClick={() => { onChange({ preset: 'custom', from: customFrom, to: customTo }); setMobileOpen(false) }}>Terapkan</Button>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  </div>
}
