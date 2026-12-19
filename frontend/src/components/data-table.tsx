import { flexRender, getCoreRowModel, getFilteredRowModel, getPaginationRowModel, getSortedRowModel, useReactTable, type ColumnDef, type Row, type RowData, type SortingState } from '@tanstack/react-table'
import { useVirtualizer } from '@tanstack/react-virtual'
import { CalendarDays, Check, CheckCircle2, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, ChevronsUpDown, ListFilter, RotateCcw } from 'lucide-react'
import { Fragment, useEffect, useMemo, useRef, useState, type ComponentType, type ReactNode } from 'react'
import { cn } from 'cn'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Select, SelectContent, SelectItem, SelectTrigger } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'

declare module '@tanstack/react-table' {
  interface ColumnMeta<TData extends RowData, TValue> {
    filterVariant?: 'text' | 'select'
    mobileRole?: 'title' | 'detail' | 'actions' | 'hidden'
    mobileLabel?: string
  }
}

export type DataTablePagination = {
  pageIndex: number
  pageSize: number
  pageCount: number
  totalRows?: number
  label?: string
  pageSizeOptions?: number[]
  statusText?: string
  onPageChange: (pageIndex: number) => void
  onPageSizeChange?: (pageSize: number) => void
}

export type DataTableClientPagination = {
  initialPageSize?: number
  pageSizeOptions?: number[]
  resultLabel?: string
  statusText?: string
}

export type DataTableVirtualization = {
  estimateSize?: number
  overscan?: number
}

export type DataTableServerColumnFilter = {
  id: string
  label: string
  value: string
  onChange: (value: string) => void
  options?: Array<{ value: string; label: string }>
  inputType?: 'text' | 'date'
  placeholder?: string
}

export type DataTableServerSorting = { id: string; desc: boolean } | null
export type DataTableFilterShortcutItem = { id: string; label: string; active?: boolean; content: ReactNode }

export type DataTableDateRange = { preset: 'today' | 'week' | 'month' | '30days' | 'year' | 'custom'; from: string; to: string } | null
export type DataTableDateFilter<TData> = {
  getDate: (row: TData) => string | null | undefined
  defaultPreset?: 'today' | 'week' | 'month' | '30days' | 'year'
  server?: boolean
  value?: DataTableDateRange
  onChange?: (range: DataTableDateRange) => void
}

function localDateString(date: Date) {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}`
}

function dateRangeForPreset(preset: NonNullable<DataTableDateRange>['preset'], now = new Date()): DataTableDateRange {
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

function DateRangeControls({ value, onChange }: { value: DataTableDateRange; onChange: (range: DataTableDateRange) => void }) {
  const [open, setOpen] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [customFrom, setCustomFrom] = useState(value?.preset === 'custom' ? value.from : '')
  const [customTo, setCustomTo] = useState(value?.preset === 'custom' ? value.to : '')
  const monthLabel = new Intl.DateTimeFormat('id-ID', { month: 'long', timeZone: 'Asia/Jakarta' }).format(new Date())
  const presets = [{ id: 'today', label: 'Hari ini' }, { id: 'week', label: 'Minggu ini' }, { id: 'month', label: monthLabel }, { id: '30days', label: '30 hari' }, { id: 'year', label: 'Tahun ini' }] as const
  const activeLabel = !value ? 'Semua tanggal' : value.preset === 'custom' ? 'Custom' : presets.find((preset) => preset.id === value.preset)?.label ?? 'Semua tanggal'
  useEffect(() => {
    if (value?.preset === 'custom') {
      setCustomFrom(value.from)
      setCustomTo(value.to)
    }
  }, [value?.from, value?.preset, value?.to])
  return <div className="data-table-date-controls" aria-label="Filter rentang tanggal">
    <button type="button" className="data-table-date-preset" aria-pressed={!value} onClick={() => onChange(null)}>Semua tanggal</button>
    {presets.map((preset) => <button type="button" key={preset.id} className="data-table-date-preset" aria-pressed={value?.preset === preset.id} onClick={() => onChange(dateRangeForPreset(preset.id))}>{preset.label}</button>)}
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild><Button type="button" variant="outline" className={`data-table-date-filter${value?.preset === 'custom' ? ' is-active' : ''}`}><CalendarDays size={14} /><span>Custom</span><ChevronDown size={13} /></Button></PopoverTrigger>
      <PopoverContent align="end" className="data-table-date-popover ring-0">
        <strong className="data-table-date-popover-title">Rentang tanggal</strong>
        <div className="data-table-date-custom">
          <label>Dari<Input type="date" value={customFrom} onChange={(event) => setCustomFrom(event.target.value)} aria-label="Tanggal mulai" /></label>
          <label>Sampai<Input type="date" value={customTo} min={customFrom || undefined} onChange={(event) => setCustomTo(event.target.value)} aria-label="Tanggal akhir" /></label>
          <Button type="button" size="sm" disabled={!customFrom || !customTo || customTo < customFrom} onClick={() => { onChange({ preset: 'custom', from: customFrom, to: customTo }); setOpen(false) }}>Terapkan</Button>
        </div>
      </PopoverContent>
    </Popover>
    <Popover open={mobileOpen} onOpenChange={setMobileOpen}>
      <PopoverTrigger asChild><Button type="button" variant="outline" className="data-table-mobile-date-trigger"><CalendarDays size={15} /><span>{activeLabel}</span><ChevronDown size={14} /></Button></PopoverTrigger>
      <PopoverContent align="end" className="data-table-mobile-date-popover ring-0">
        <strong className="data-table-date-popover-title">Filter tanggal</strong>
        <button type="button" className="data-table-mobile-date-option" aria-pressed={!value} onClick={() => { onChange(null); setMobileOpen(false) }}><span>Semua tanggal</span>{!value && <Check size={15} />}</button>
        {presets.map((preset) => <button type="button" key={preset.id} className="data-table-mobile-date-option" aria-pressed={value?.preset === preset.id} onClick={() => { onChange(dateRangeForPreset(preset.id)); setMobileOpen(false) }}><span>{preset.label}</span>{value?.preset === preset.id && <Check size={15} />}</button>)}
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

function ColumnValueOptions({
  options,
  selectedValue,
  onSelect,
}: {
  options: string[]
  selectedValue?: string
  onSelect: (value?: string) => void
}) {
  const [search, setSearch] = useState('')
  const visibleOptions = options.filter((option) => option.toLocaleLowerCase('id-ID').includes(search.toLocaleLowerCase('id-ID')))
  return <div className="data-table-filter-options">
    {options.length > 8 && <Input autoFocus value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Cari pilihan" aria-label="Cari pilihan filter" />}
    <div className="data-table-filter-option-list" aria-label="Pilihan filter">
      <button type="button" className="data-table-filter-option" aria-pressed={!selectedValue} onClick={() => onSelect()}>
        <span>Semua</span>{!selectedValue && <Check size={15} aria-hidden="true" />}
      </button>
      {visibleOptions.map((option) => <button key={option} type="button" className="data-table-filter-option" aria-pressed={selectedValue === option} onClick={() => onSelect(option)}>
        <span>{option}</span>{selectedValue === option && <Check size={15} aria-hidden="true" />}
      </button>)}
      {visibleOptions.length === 0 && <p className="data-table-filter-options-empty">Pilihan tidak ditemukan.</p>}
    </div>
  </div>
}

function ServerColumnFilterControl({ filter, open, onOpenChange }: { filter: DataTableServerColumnFilter; open: boolean; onOpenChange: (open: boolean) => void }) {
  const active = Boolean(filter.value)
  return <Popover open={open} onOpenChange={onOpenChange}>
    <PopoverTrigger asChild><button type="button" className={cn('data-table-header-control', active && 'is-active')} aria-label={`Filter ${filter.label}`} title={`Filter ${filter.label}`}><ListFilter size={14} /></button></PopoverTrigger>
    <PopoverContent align="start" className="data-table-filter-popover ring-0">
      <div className="data-table-filter-title">Filter {filter.label}</div>
      {filter.options ? <div className="data-table-filter-options"><div className="data-table-filter-option-list" aria-label={`Pilihan ${filter.label}`}>
        <button type="button" className="data-table-filter-option" aria-pressed={!active} onClick={() => { filter.onChange(''); onOpenChange(false) }}><span>Semua</span>{!active && <Check size={15} aria-hidden="true" />}</button>
        {filter.options.map((option) => <button key={option.value} type="button" className="data-table-filter-option" aria-pressed={filter.value === option.value} onClick={() => { filter.onChange(option.value); onOpenChange(false) }}><span>{option.label}</span>{filter.value === option.value && <Check size={15} aria-hidden="true" />}</button>)}
      </div></div> : <>
        <Input type={filter.inputType ?? 'text'} autoFocus value={filter.value} onChange={(event) => filter.onChange(event.target.value)} placeholder={filter.placeholder ?? 'Ketik untuk memfilter'} />
        {active && <button type="button" className="data-table-filter-clear" onClick={() => filter.onChange('')}>Hapus filter</button>}
      </>}
    </PopoverContent>
  </Popover>
}

type DataTableProps<TData> = {
  columns: ColumnDef<TData, any>[]
  data: TData[]
  ariaLabel: string
  className?: string
  paginationClassName?: string
  emptyMessage?: string
  pagination?: DataTablePagination
  clientPagination?: DataTableClientPagination
  virtualization?: DataTableVirtualization
  enableSorting?: boolean
  enableFiltering?: boolean
  headerIcons?: Record<string, ComponentType<{ size?: number; className?: string }>>
  headerClassNames?: Record<string, string>
  cellClassNames?: Record<string, string>
  emptyContent?: ReactNode
  toolbar?: ReactNode
  toolbarAfterDate?: ReactNode
  filterShortcutItems?: DataTableFilterShortcutItem[]
  externalFilterActive?: boolean
  onResetExternalFilters?: () => void
  dateFilter?: DataTableDateFilter<TData>
  serverColumnFilters?: DataTableServerColumnFilter[]
  serverSorting?: DataTableServerSorting
  onServerSortingChange?: (sorting: DataTableServerSorting) => void
  renderMobileRow?: (row: Row<TData>) => ReactNode
  mobileCardMode?: 'auto' | 'off'
  renderExpandedRow?: (row: Row<TData>) => ReactNode
  variant?: 'standard' | 'default'
}

function DefaultMobileCard<TData>({ row }: { row: Row<TData> }) {
  const cells = row.getVisibleCells().filter((cell) => cell.column.columnDef.meta?.mobileRole !== 'hidden')
  const isActionsCell = (cell: (typeof cells)[number]) => {
    const role = cell.column.columnDef.meta?.mobileRole
    return role === 'actions' || ['action', 'actions', 'aksi'].includes(cell.column.id.toLocaleLowerCase('id-ID'))
  }
  const titleCell = cells.find((cell) => cell.column.columnDef.meta?.mobileRole === 'title')
    ?? cells.find((cell) => !isActionsCell(cell))
  const actionCells = cells.filter(isActionsCell)
  const detailCells = cells.filter((cell) => cell !== titleCell && !isActionsCell(cell) && cell.column.columnDef.meta?.mobileRole !== 'title')
  const labelFor = (cell: (typeof cells)[number]) => cell.column.columnDef.meta?.mobileLabel
    ?? (typeof cell.column.columnDef.header === 'string' ? cell.column.columnDef.header : cell.column.id)

  return <article className="data-table-mobile-card">
    {titleCell && <div className="data-table-mobile-card-heading">
      <div className="data-table-mobile-card-title">{flexRender(titleCell.column.columnDef.cell, titleCell.getContext())}</div>
      {actionCells.length > 0 && <div className="data-table-mobile-card-actions">{actionCells.map((cell) => <Fragment key={cell.id}>{flexRender(cell.column.columnDef.cell, cell.getContext())}</Fragment>)}</div>}
    </div>}
    {detailCells.length > 0 && <dl className="data-table-mobile-card-details">{detailCells.map((cell) => <div key={cell.id}>
      <dt>{labelFor(cell)}</dt>
      <dd>{flexRender(cell.column.columnDef.cell, cell.getContext())}</dd>
    </div>)}</dl>}
    {!titleCell && actionCells.length > 0 && <div className="data-table-mobile-card-actions">{actionCells.map((cell) => <Fragment key={cell.id}>{flexRender(cell.column.columnDef.cell, cell.getContext())}</Fragment>)}</div>}
  </article>
}

export function DataTable<TData>({
  columns,
  data,
  ariaLabel,
  className,
  paginationClassName,
  emptyMessage = 'Tidak ada data.',
  pagination,
  clientPagination,
  virtualization,
  enableSorting = false,
  enableFiltering = false,
  headerIcons,
  headerClassNames,
  cellClassNames,
  emptyContent,
  toolbar,
  toolbarAfterDate,
  filterShortcutItems = [],
  externalFilterActive = false,
  onResetExternalFilters,
  dateFilter,
  serverColumnFilters = [],
  serverSorting,
  onServerSortingChange,
  renderMobileRow,
  mobileCardMode = 'auto',
  renderExpandedRow,
  variant = 'standard',
}: DataTableProps<TData>) {
  const [sorting, setSorting] = useState<SortingState>([])
  const [filterColumnId, setFilterColumnId] = useState<string | null>(null)
  const [filterShortcutOpen, setFilterShortcutOpen] = useState(false)
  const [filterShortcutColumnId, setFilterShortcutColumnId] = useState<string | null>(null)
  const [clientPage, setClientPage] = useState({ pageIndex: 0, pageSize: clientPagination?.initialPageSize ?? 10 })
  const [internalDateRange, setInternalDateRange] = useState<DataTableDateRange>(() => dateRangeForPreset(dateFilter?.defaultPreset ?? 'month'))
  const activeDateRange = dateFilter ? (dateFilter.value !== undefined ? dateFilter.value : internalDateRange) : null
  const changeDateRange = (range: DataTableDateRange) => {
    if (dateFilter?.value === undefined) setInternalDateRange(range)
    setClientPage((current) => ({ ...current, pageIndex: 0 }))
    dateFilter?.onChange?.(range)
  }
  const dateFilteredData = useMemo(() => dateFilter && !dateFilter.server && activeDateRange ? data.filter((item) => {
    const date = dateFilter.getDate(item)?.slice(0, 10) ?? ''
    return date >= activeDateRange.from && date <= activeDateRange.to
  }) : data, [data, dateFilter, activeDateRange])
  const table = useReactTable({
    data: dateFilteredData,
    columns,
    getCoreRowModel: getCoreRowModel(),
    ...(enableFiltering ? { getFilteredRowModel: getFilteredRowModel() } : {}),
    ...(enableSorting && serverSorting === undefined ? { getSortedRowModel: getSortedRowModel() } : {}),
    ...(clientPagination && !pagination ? { getPaginationRowModel: getPaginationRowModel() } : {}),
    ...(pagination ? { manualPagination: true, pageCount: pagination.pageCount } : {}),
    ...(serverSorting !== undefined ? { manualSorting: true } : {}),
    state: {
      ...(enableSorting ? { sorting: serverSorting !== undefined ? (serverSorting ? [serverSorting] : []) : sorting } : {}),
      ...(pagination ? { pagination: { pageIndex: pagination.pageIndex, pageSize: pagination.pageSize } } : clientPagination ? { pagination: clientPage } : {}),
    },
    onSortingChange: enableSorting ? serverSorting !== undefined
      ? (updater) => {
        const current = serverSorting ? [serverSorting] : []
        const next = typeof updater === 'function' ? updater(current) : updater
        onServerSortingChange?.(next[0] ? { id: next[0].id, desc: next[0].desc } : null)
      }
      : setSorting : undefined,
    onPaginationChange: pagination
      ? (updater) => {
        const current = { pageIndex: pagination.pageIndex, pageSize: pagination.pageSize }
        const next = typeof updater === 'function' ? updater(current) : updater
        pagination.onPageChange(next.pageIndex)
      }
      : clientPagination ? (updater) => setClientPage((current) => typeof updater === 'function' ? updater(current) : updater) : undefined,
  })

  const resetFilters = () => {
    table.resetColumnFilters()
    serverColumnFilters.forEach((filter) => filter.onChange(''))
    setFilterColumnId(null)
    if (pagination && pagination.pageIndex > 0) pagination.onPageChange(0)
    setClientPage((current) => current.pageIndex === 0 ? current : { ...current, pageIndex: 0 })
    if (dateFilter) changeDateRange(dateRangeForPreset(dateFilter.defaultPreset ?? 'month'))
    onResetExternalFilters?.()
  }

  const selectFilterOptions = useMemo(() => new Map(
    table.getAllLeafColumns()
      .filter((column) => column.columnDef.meta?.filterVariant === 'select')
      .map((column) => [
        column.id,
        [...new Set(table.getCoreRowModel().rows
          .map((row) => row.getValue(column.id))
          .filter((value) => value != null && value !== '')
          .map(String))].sort((a, b) => a.localeCompare(b, 'id-ID')),
      ]),
  ), [table, dateFilteredData])

  const filteredCount = table.getFilteredRowModel().rows.length
  const rows = table.getRowModel().rows
  const scrollElementRef = useRef<HTMLDivElement>(null)
  const rowVirtualizer = useVirtualizer({
    count: virtualization ? rows.length : 0,
    getScrollElement: () => scrollElementRef.current,
    estimateSize: () => virtualization?.estimateSize ?? 62,
    overscan: virtualization?.overscan ?? 6,
  })
  useEffect(() => {
    if (virtualization) scrollElementRef.current?.scrollTo({ top: 0 })
  }, [data, pagination?.pageIndex, virtualization])
  const currentPageIndex = pagination?.pageIndex ?? clientPage.pageIndex
  const currentPageSize = pagination?.pageSize ?? clientPage.pageSize
  const pageCount = pagination?.pageCount ?? table.getPageCount()
  const firstResult = filteredCount ? currentPageIndex * currentPageSize + 1 : 0
  const lastResult = Math.min(currentPageIndex * currentPageSize + currentPageSize, filteredCount)
  const filterColumns = enableFiltering ? table.getAllLeafColumns().filter((column) => column.getCanFilter()) : []
  const shortcutServerFilters = serverColumnFilters.filter((filter) => Boolean(table.getColumn(filter.id)))
  const activeColumnFilters = table.getState().columnFilters.length
  const activeServerColumnFilters = serverColumnFilters.filter((filter) => Boolean(filter.value)).length
  const serverColumnFilterMap = useMemo(() => new Map(serverColumnFilters.map((filter) => [filter.id, filter])), [serverColumnFilters])
  const showResetFilters = activeColumnFilters > 0 || activeServerColumnFilters > 0 || externalFilterActive || Boolean(dateFilter)
  const headerLabel = (columnId: string) => {
    const header = table.getColumn(columnId)?.columnDef.header
    return typeof header === 'string' ? header : columnId
  }
  const mobileCardsEnabled = variant === 'standard' && mobileCardMode !== 'off'

  return (
    <div data-mobile-card-view={mobileCardsEnabled ? 'true' : undefined} className={cn('min-w-0', variant === 'standard' ? 'data-table-standard' : 'grid gap-3')}>
      {(toolbar || toolbarAfterDate || dateFilter || mobileCardsEnabled) && <div className={variant === 'standard' ? 'data-table-standard-toolbar' : 'data-table-toolbar'}>
        {(toolbar || toolbarAfterDate || dateFilter) && <div className={variant === 'standard' ? 'data-table-standard-toolbar-content' : 'data-table-toolbar-content'}>
          {toolbar}
          {dateFilter && <DateRangeControls value={activeDateRange} onChange={changeDateRange} />}
          {toolbarAfterDate}
          {variant === 'standard' && (filterColumns.length > 0 || filterShortcutItems.length > 0) && <Popover open={filterShortcutOpen} onOpenChange={setFilterShortcutOpen}>
            <PopoverTrigger asChild><button type="button" className="data-table-filter-shortcut" aria-label="Buka filter" title="Filter"><ListFilter size={16} /></button></PopoverTrigger>
            <PopoverContent align="end" className="data-table-filter-shortcut-menu ring-0" data-filter-nested={filterShortcutColumnId ? 'true' : undefined}>
              <div className="data-table-filter-shortcut-list">
                {shortcutServerFilters.map((filter) => <button type="button" className={`data-table-filter-shortcut-option${filterShortcutColumnId === filter.id ? ' is-open' : ''}`} key={filter.id} aria-expanded={filterShortcutColumnId === filter.id} onClick={() => setFilterShortcutColumnId((current) => current === filter.id ? null : filter.id)}>
                  <span>{filter.label}</span><span className="data-table-filter-shortcut-option-meta">{filter.value && <Check size={14} aria-label="Filter aktif" />}<ChevronRight size={14} /></span>
                </button>)}
                {filterColumns.filter((column) => !serverColumnFilterMap.has(column.id)).map((column) => <button type="button" className={`data-table-filter-shortcut-option${filterShortcutColumnId === column.id ? ' is-open' : ''}`} key={column.id} aria-expanded={filterShortcutColumnId === column.id} onClick={() => setFilterShortcutColumnId((current) => current === column.id ? null : column.id)}>
                  <span>{headerLabel(column.id)}</span><span className="data-table-filter-shortcut-option-meta">{column.getIsFiltered() && <Check size={14} aria-label="Filter aktif" />}<ChevronRight size={14} /></span>
                </button>)}
                {filterShortcutItems.map((item) => <button type="button" className={`data-table-filter-shortcut-option${filterShortcutColumnId === `extra:${item.id}` ? ' is-open' : ''}`} key={`extra:${item.id}`} aria-expanded={filterShortcutColumnId === `extra:${item.id}`} onClick={() => setFilterShortcutColumnId((current) => current === `extra:${item.id}` ? null : `extra:${item.id}`)}>
                  <span>{item.label}</span><span className="data-table-filter-shortcut-option-meta">{item.active && <Check size={14} aria-label="Filter aktif" />}<ChevronRight size={14} /></span>
                </button>)}
              </div>
              {filterShortcutColumnId?.startsWith('extra:') && (() => {
                const item = filterShortcutItems.find((candidate) => `extra:${candidate.id}` === filterShortcutColumnId)
                if (!item) return null
                return <div className="data-table-filter-popover data-table-filter-shortcut-submenu">
                  <button type="button" className="data-table-filter-shortcut-back" onClick={() => setFilterShortcutColumnId(null)}><ChevronLeft size={16} />Kembali</button>
                  <div className="data-table-filter-title">{item.label}</div>
                  {item.content}
                </div>
              })()}
              {filterShortcutColumnId && !filterShortcutColumnId.startsWith('extra:') && (() => {
                const serverFilter = serverColumnFilterMap.get(filterShortcutColumnId)
                if (serverFilter) return <div className="data-table-filter-popover data-table-filter-shortcut-submenu">
                  <button type="button" className="data-table-filter-shortcut-back" onClick={() => setFilterShortcutColumnId(null)}><ChevronLeft size={16} />Kembali</button>
                  <div className="data-table-filter-title">Filter {serverFilter.label}</div>
                  {serverFilter.options ? <div className="data-table-filter-options"><div className="data-table-filter-option-list" aria-label={`Pilihan ${serverFilter.label}`}>
                    <button type="button" className="data-table-filter-option" aria-pressed={!serverFilter.value} onClick={() => serverFilter.onChange('')}><span>Semua</span>{!serverFilter.value && <Check size={15} aria-hidden="true" />}</button>
                    {serverFilter.options.map((option) => <button type="button" className="data-table-filter-option" key={option.value} aria-pressed={serverFilter.value === option.value} onClick={() => serverFilter.onChange(option.value)}><span>{option.label}</span>{serverFilter.value === option.value && <Check size={15} aria-hidden="true" />}</button>)}
                  </div></div> : <>
                    <Input type={serverFilter.inputType ?? 'text'} value={serverFilter.value} onChange={(event) => serverFilter.onChange(event.target.value)} placeholder={serverFilter.placeholder ?? 'Ketik untuk memfilter'} />
                    {serverFilter.value && <button type="button" className="data-table-filter-clear" onClick={() => serverFilter.onChange('')}>Hapus filter</button>}
                  </>}
                </div>
                const column = table.getColumn(filterShortcutColumnId)
                if (!column) return null
                const label = headerLabel(column.id)
                const options = selectFilterOptions.get(column.id) ?? []
                return <div className="data-table-filter-popover data-table-filter-shortcut-submenu">
                  <button type="button" className="data-table-filter-shortcut-back" onClick={() => setFilterShortcutColumnId(null)}><ChevronLeft size={16} />Kembali</button>
                  <div className="data-table-filter-title">Filter {label}</div>
                  {column.columnDef.meta?.filterVariant === 'select' ? <ColumnValueOptions options={options} selectedValue={column.getFilterValue() as string | undefined} onSelect={(value) => column.setFilterValue(value)} /> : <>
                    <Input value={(column.getFilterValue() ?? '') as string} onChange={(event) => column.setFilterValue(event.target.value || undefined)} placeholder="Ketik untuk memfilter" />
                    {column.getIsFiltered() && <button type="button" className="data-table-filter-clear" onClick={() => column.setFilterValue(undefined)}>Hapus filter</button>}
                  </>}
                </div>
              })()}
            </PopoverContent>
          </Popover>}
          {showResetFilters && <button type="button" className="data-table-reset-filters" aria-label="Reset filter" title="Reset filter" onClick={resetFilters}><RotateCcw size={16} /></button>}
        </div>}
      </div>}
      {mobileCardsEnabled && <div className="data-table-mobile-cards" role="list" aria-label={ariaLabel}>
        {rows.length ? rows.map((row) => <div role="listitem" key={row.id}>{renderMobileRow ? renderMobileRow(row) : <DefaultMobileCard row={row} />}</div>) : <div className="data-table-mobile-empty">{emptyContent ?? emptyMessage}</div>}
      </div>}
      <div ref={scrollElementRef} className={cn('data-table-standard-grid relative w-full overflow-x-auto', className)} role="region" aria-label={ariaLabel} tabIndex={0}>
        <Table className={variant === 'standard' ? 'data-table-standard-table' : undefined}>
          <TableHeader>
            {table.getHeaderGroups().map((headerGroup) => <TableRow key={headerGroup.id}>
              {headerGroup.headers.map((header) => <TableHead key={header.id} data-column-id={header.column.id} className={headerClassNames?.[header.column.id]}>
                {header.isPlaceholder ? null : <span className="data-table-header-content">
                  {headerIcons?.[header.column.id] && (() => {
                    const Icon = headerIcons[header.column.id]
                    return <Icon size={16} className="data-table-header-icon" aria-hidden="true" />
                  })()}
                  <span className="data-table-header-label">{flexRender(header.column.columnDef.header, header.getContext())}</span>
                  {enableSorting && header.column.getCanSort() && <button
                    type="button"
                    className="data-table-header-control"
                    aria-label={`Urutkan ${header.column.id}`}
                    title={header.column.getIsSorted() === 'asc' ? 'Urutan naik' : header.column.getIsSorted() === 'desc' ? 'Urutan turun' : 'Urutkan'}
                    onClick={header.column.getToggleSortingHandler()}
                  >{header.column.getIsSorted() === 'asc' ? <ChevronUp size={14} /> : header.column.getIsSorted() === 'desc' ? <ChevronDown size={14} /> : <ChevronsUpDown size={14} />}</button>}
                  {serverColumnFilterMap.has(header.column.id) && <ServerColumnFilterControl
                    filter={serverColumnFilterMap.get(header.column.id)!}
                    open={filterColumnId === header.column.id}
                    onOpenChange={(open) => setFilterColumnId(open ? header.column.id : null)}
                  />}
                  {!serverColumnFilterMap.has(header.column.id) && enableFiltering && header.column.getCanFilter() && <Popover open={filterColumnId === header.column.id} onOpenChange={(open) => setFilterColumnId(open ? header.column.id : null)}>
                    <PopoverTrigger asChild>
                      <button type="button" className={cn('data-table-header-control', header.column.getIsFiltered() && 'is-active')} aria-label={`Filter ${header.column.id}`} title="Filter kolom">
                        <ListFilter size={14} />
                      </button>
                    </PopoverTrigger>
                    <PopoverContent align="start" className="data-table-filter-popover ring-0">
                      <div className="data-table-filter-title">Filter {String(header.column.columnDef.header ?? header.column.id)}</div>
                      {header.column.columnDef.meta?.filterVariant === 'select' ? <ColumnValueOptions
                        options={selectFilterOptions.get(header.column.id) ?? []}
                        selectedValue={header.column.getFilterValue() as string | undefined}
                        onSelect={(value) => {
                          header.column.setFilterValue(value)
                          setFilterColumnId(null)
                        }}
                      /> : <Input id={`filter-${header.column.id}`} autoFocus value={(header.column.getFilterValue() ?? '') as string} onChange={(event) => header.column.setFilterValue(event.target.value || undefined)} placeholder="Ketik untuk memfilter" />}
                      {header.column.getIsFiltered() && header.column.columnDef.meta?.filterVariant !== 'select' && <button type="button" className="data-table-filter-clear" onClick={() => header.column.setFilterValue(undefined)}>Hapus filter</button>}
                    </PopoverContent>
                  </Popover>}
                </span>}
              </TableHead>)}
            </TableRow>)}
          </TableHeader>
          <TableBody>
            {rows.length ? (virtualization ? <>
              {rowVirtualizer.getVirtualItems().length > 0 && rowVirtualizer.getVirtualItems()[0].start > 0 && <TableRow aria-hidden="true"><TableCell colSpan={Math.max(columns.length, 1)} className="data-table-virtual-spacer" style={{ height: rowVirtualizer.getVirtualItems()[0].start }} /></TableRow>}
              {rowVirtualizer.getVirtualItems().map((virtualRow) => {
                const row = rows[virtualRow.index]
                return <Fragment key={row.id}>
                  <TableRow data-index={virtualRow.index} ref={rowVirtualizer.measureElement}>
                    {row.getVisibleCells().map((cell) => <TableCell key={cell.id} data-column-id={cell.column.id} className={cellClassNames?.[cell.column.id]}>
                      {flexRender(cell.column.columnDef.cell, cell.getContext())}
                    </TableCell>)}
                  </TableRow>
                  {renderExpandedRow?.(row)}
                </Fragment>
              })}
              {rowVirtualizer.getTotalSize() > (rowVirtualizer.getVirtualItems().at(-1)?.end ?? 0) && <TableRow aria-hidden="true"><TableCell colSpan={Math.max(columns.length, 1)} className="data-table-virtual-spacer" style={{ height: rowVirtualizer.getTotalSize() - (rowVirtualizer.getVirtualItems().at(-1)?.end ?? 0) }} /></TableRow>}
            </> : rows.map((row) => <Fragment key={row.id}>
              <TableRow>
                {row.getVisibleCells().map((cell) => <TableCell key={cell.id} data-column-id={cell.column.id} className={cellClassNames?.[cell.column.id]}>
                  {flexRender(cell.column.columnDef.cell, cell.getContext())}
                </TableCell>)}
              </TableRow>
              {renderExpandedRow?.(row)}
            </Fragment>)) : <TableRow>
              <TableCell colSpan={Math.max(columns.length, 1)} className="data-table-empty">{emptyContent ?? emptyMessage}</TableCell>
            </TableRow>}
          </TableBody>
        </Table>
      </div>
      {pagination && pagination.pageCount > 0 && (variant === 'standard' ? <div className="data-table-standard-footer">
        <span className="data-table-standard-range">{pagination.label || `Halaman ${pagination.pageIndex + 1} dari ${pagination.pageCount}`}</span>
        <div className="data-table-standard-footer-controls">
          {pagination.statusText && <span className="data-table-standard-status"><CheckCircle2 size={14} aria-hidden="true" />{pagination.statusText}</span>}
          {pagination.onPageSizeChange && <Select value={String(pagination.pageSize)} onValueChange={(value) => pagination.onPageSizeChange?.(Number(value))}>
            <SelectTrigger className="data-table-standard-page-size" aria-label="Jumlah baris per halaman">{pagination.pageSize} / halaman</SelectTrigger>
            <SelectContent>{(pagination.pageSizeOptions ?? [10, 25, 50]).map((size) => <SelectItem key={size} value={String(size)}>{size} / halaman</SelectItem>)}</SelectContent>
          </Select>}
          <span className="data-table-standard-page-count">{pagination.pageIndex + 1} / {pagination.pageCount}</span>
          <button type="button" className="data-table-standard-page-button" aria-label="Halaman sebelumnya" disabled={pagination.pageIndex <= 0} onClick={() => pagination.onPageChange(pagination.pageIndex - 1)}><ChevronLeft size={16} /></button>
          <button type="button" className="data-table-standard-page-button" aria-label="Halaman berikutnya" disabled={pagination.pageIndex + 1 >= pagination.pageCount} onClick={() => pagination.onPageChange(pagination.pageIndex + 1)}><ChevronRight size={16} /></button>
        </div>
      </div> : <div className={cn('flex flex-wrap items-center justify-between gap-3 text-sm text-muted-foreground', paginationClassName)}>
        <span>{pagination.label || <>
          Halaman {pagination.pageIndex + 1} dari {pagination.pageCount}
          {pagination.totalRows !== undefined ? ` · ${new Intl.NumberFormat('id-ID').format(pagination.totalRows)} data` : ''}
        </>}</span>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" disabled={pagination.pageIndex <= 0} onClick={() => pagination.onPageChange(pagination.pageIndex - 1)}>
            <ChevronLeft size={15} />Sebelumnya
          </Button>
          <Button variant="outline" size="sm" disabled={pagination.pageIndex + 1 >= pagination.pageCount} onClick={() => pagination.onPageChange(pagination.pageIndex + 1)}>
            Berikutnya<ChevronRight size={15} />
          </Button>
        </div>
      </div>)}
      {clientPagination && <div className="data-table-standard-footer">
        <span className="data-table-standard-range">Menampilkan {firstResult}–{lastResult} dari {filteredCount} {clientPagination.resultLabel || 'data'}</span>
        <div className="data-table-standard-footer-controls">
          {clientPagination.statusText && <span className="data-table-standard-status"><CheckCircle2 size={14} aria-hidden="true" />{clientPagination.statusText}</span>}
          <Select value={String(currentPageSize)} onValueChange={(value) => table.setPageSize(Number(value))}>
            <SelectTrigger className="data-table-standard-page-size" aria-label="Jumlah baris per halaman">{currentPageSize} / halaman</SelectTrigger>
            <SelectContent>{(clientPagination.pageSizeOptions ?? [10, 25, 50]).map((size) => <SelectItem key={size} value={String(size)}>{size} / halaman</SelectItem>)}</SelectContent>
          </Select>
          <span className="data-table-standard-page-count">{Math.min(currentPageIndex + 1, Math.max(pageCount, 1))} / {Math.max(pageCount, 1)}</span>
          <button type="button" className="data-table-standard-page-button" aria-label="Halaman sebelumnya" disabled={!table.getCanPreviousPage()} onClick={() => table.previousPage()}><ChevronLeft size={16} /></button>
          <button type="button" className="data-table-standard-page-button" aria-label="Halaman berikutnya" disabled={!table.getCanNextPage()} onClick={() => table.nextPage()}><ChevronRight size={16} /></button>
        </div>
      </div>}
    </div>
  )
}

export { DataTable as VisitinTable }
