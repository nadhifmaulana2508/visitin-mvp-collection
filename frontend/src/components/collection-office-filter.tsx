import { Fragment, useEffect, useState, type ReactNode } from 'react'
import { Check, ChevronLeft, ChevronRight, ListFilter, RotateCcw, SlidersHorizontal } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { FilterMenuSelect } from '@/components/filter-menu-select'
import { Input } from '@/components/ui/input'
import type { PhKorwilOption, PhOfficeOption } from '@/lib/collection-ph-api'

type CollectionOfficeFilterProps = {
  korwils: PhKorwilOption[]
  offices: PhOfficeOption[]
  korwilValue: string
  officeValue: string
  additionalActiveCount?: number
  panelClassName?: string
  standardTrigger?: boolean
  open?: boolean
  onOpenChange?: (open: boolean) => void
  children?: ReactNode
  filterItems?: Array<{ id: string; label: string; active?: boolean; content: ReactNode }>
  onKorwilChange: (value: string) => void
  onOfficeChange: (value: string) => void
  onResetAdditional?: () => void
}

type CompactFilterPopoverProps = {
  activeCount?: number
  onReset?: () => void
  children: ReactNode
  label?: string
}

export function CompactFilterPopover({ activeCount = 0, onReset, children, label = 'Filter' }: CompactFilterPopoverProps) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button type="button" variant="outline" size="icon" className="collection-office-filter-trigger" aria-label={label} title={label}>
          <SlidersHorizontal size={14} />
          {activeCount > 0 && <Badge variant="secondary">{activeCount}</Badge>}
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        sideOffset={7}
        className="collection-office-filter-panel compact-filter-panel"
        onInteractOutside={(event) => {
          if (event.target instanceof Element && event.target.closest('[data-slot="dropdown-menu-content"], [data-slot="select-content"]')) event.preventDefault()
        }}
      >
        <div className="collection-office-filter-heading">
          <strong>{label}</strong>
          <Button type="button" variant="ghost" size="sm" onClick={onReset} disabled={activeCount === 0 || !onReset}>
            <RotateCcw size={13} /> Reset
          </Button>
        </div>
        <div className="collection-filter-additional">{children}</div>
      </PopoverContent>
    </Popover>
  )
}

export function CollectionFiltersPopover({
  korwils,
  offices,
  korwilValue,
  officeValue,
  additionalActiveCount = 0,
  panelClassName = '',
  standardTrigger = false,
  open,
  onOpenChange,
  children,
  filterItems,
  onKorwilChange,
  onOfficeChange,
  onResetAdditional,
}: CollectionOfficeFilterProps) {
  const [internalOpen, setInternalOpen] = useState(false)
  const [activeSubmenu, setActiveSubmenu] = useState<string | null>(null)
  const [mobileViewport, setMobileViewport] = useState(false)
  const [locationSearch, setLocationSearch] = useState('')
  const isOpen = open ?? internalOpen
  const setIsOpen = onOpenChange ?? setInternalOpen
  useEffect(() => {
    const media = window.matchMedia('(max-width: 767px)')
    const updateViewport = () => setMobileViewport(media.matches)
    updateViewport()
    media.addEventListener('change', updateViewport)
    return () => media.removeEventListener('change', updateViewport)
  }, [])
  const hasOfficeFilter = officeValue !== 'all'
  const hasLocationFilter = hasOfficeFilter || korwilValue !== 'all'
  const selectedFilter = hasOfficeFilter
    ? `office:${officeValue}`
    : korwilValue !== 'all'
      ? `korwil:${korwilValue}`
      : 'all'
  const activeCount = Number(hasLocationFilter) + additionalActiveCount
  const ungroupedOffices = offices.filter((office) => !office.korwil || !korwils.some((korwil) => korwil.key === office.korwil))
  const locationOptions: Array<{ value: string; label: string; group?: string; inset?: boolean }> = [
    { value: 'all', label: 'Semua kantor' },
    ...korwils.flatMap((korwil) => [
      { value: `korwil:${korwil.key}`, label: `Semua kantor · ${korwil.label}`, group: korwil.label },
      ...offices
        .filter((office) => office.korwil === korwil.key)
        .map((office) => ({
          value: `office:${office.kode_kantor}`,
          label: `${office.kode_kantor} · ${office.nama_kantor}`,
          group: korwil.label,
          inset: true,
        })),
    ]),
    ...ungroupedOffices.map((office) => ({
      value: `office:${office.kode_kantor}`,
      label: `${office.kode_kantor} · ${office.nama_kantor}`,
      group: 'Kantor lainnya',
      inset: true,
    })),
  ]

  function reset() {
    onKorwilChange('all')
    onOfficeChange('all')
    onResetAdditional?.()
  }

  function updateFilter(value: string) {
    if (value === 'all') {
      onKorwilChange('all')
      onOfficeChange('all')
      return
    }

    if (value.startsWith('korwil:')) {
      onOfficeChange('all')
      onKorwilChange(value.slice('korwil:'.length))
      return
    }

    if (value.startsWith('office:')) {
      const officeCode = value.slice('office:'.length)
      const office = offices.find((item) => item.kode_kantor === officeCode)
      onKorwilChange(office?.korwil || 'all')
      onOfficeChange(officeCode)
    }
  }

  const visibleLocationOptions = locationOptions.filter((option) => option.label.toLocaleLowerCase('id-ID').includes(locationSearch.toLocaleLowerCase('id-ID')) || option.group?.toLocaleLowerCase('id-ID').includes(locationSearch.toLocaleLowerCase('id-ID')))
  const locationFilterContent = <div className="collection-filter-location-options">
    {locationOptions.length > 8 && <Input autoFocus value={locationSearch} onChange={(event) => setLocationSearch(event.target.value)} placeholder="Cari wilayah atau kantor" aria-label="Cari wilayah atau kantor" />}
    <div className="data-table-filter-option-list" role="group" aria-label="Pilihan wilayah atau kantor">
      {visibleLocationOptions.map((option, index) => <Fragment key={option.value}>
        {option.group && visibleLocationOptions[index - 1]?.group !== option.group && <div className="data-table-filter-option-group">{option.group}</div>}
        <button type="button" className={`data-table-filter-option${option.inset ? ' is-inset' : ''}`} aria-pressed={selectedFilter === option.value} onClick={() => { updateFilter(option.value); setLocationSearch(''); setActiveSubmenu(null); setIsOpen(false) }}>
          <span>{option.label}</span>{selectedFilter === option.value && <Check size={15} aria-hidden="true" />}
        </button>
      </Fragment>)}
      {visibleLocationOptions.length === 0 && <p className="data-table-filter-options-empty">Wilayah atau kantor tidak ditemukan.</p>}
    </div>
  </div>
  const standardItems = [
    { id: 'location', label: 'Wilayah / kantor', active: hasLocationFilter, content: locationFilterContent },
    ...(filterItems ?? (children ? [{ id: 'additional', label: 'Filter lainnya', active: additionalActiveCount > 0, content: <div className="collection-filter-additional">{children}</div> }] : [])),
  ]

  return (
    <Popover open={isOpen} onOpenChange={(nextOpen) => {
      setIsOpen(nextOpen)
      if (nextOpen && standardTrigger) {
        setActiveSubmenu('location')
        setLocationSearch('')
      } else if (!nextOpen) {
        setActiveSubmenu(null)
      }
    }}>
      <PopoverTrigger asChild>
        <Button type="button" variant="outline" className={standardTrigger ? 'collection-office-filter-trigger data-table-filter-shortcut' : 'collection-office-filter-trigger'} aria-label="Buka filter" title="Filter">
          {standardTrigger ? <ListFilter size={16} /> : <SlidersHorizontal size={14} />}
          <span className="sr-only">Filter</span>
          {!standardTrigger && activeCount > 0 && <Badge variant="secondary">{activeCount}</Badge>}
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align={standardTrigger && mobileViewport ? 'start' : 'end'}
        side={standardTrigger && mobileViewport ? 'bottom' : undefined}
        avoidCollisions
        sideOffset={7}
        className={standardTrigger ? 'data-table-filter-shortcut-menu ring-0' : `collection-office-filter-panel ${panelClassName}`.trim()}
        data-filter-nested={standardTrigger && activeSubmenu ? 'true' : undefined}
        onInteractOutside={(event) => {
          if (event.target instanceof Element && event.target.closest('[data-slot="dropdown-menu-content"], [data-slot="select-content"]')) event.preventDefault()
        }}
      >
        {standardTrigger ? <>
          <div className="data-table-filter-shortcut-list">
            {standardItems.map((item) => <button type="button" className={`data-table-filter-shortcut-option${activeSubmenu === item.id ? ' is-open' : ''}`} key={item.id} aria-expanded={activeSubmenu === item.id} onClick={() => setActiveSubmenu((current) => current === item.id ? null : item.id)}>
              <span>{item.label}</span><span className="data-table-filter-shortcut-option-meta">{item.active && <Check size={14} aria-label="Filter aktif" />}<ChevronRight size={14} /></span>
            </button>)}
            <div className="data-table-filter-shortcut-reset-row"><Button type="button" variant="ghost" size="sm" onClick={reset} disabled={activeCount === 0}><RotateCcw size={13} />Reset filter</Button></div>
          </div>
          {activeSubmenu && standardItems.some((item) => item.id === activeSubmenu) && <div className="data-table-filter-popover data-table-filter-shortcut-submenu">
            <button type="button" className="data-table-filter-shortcut-back" onClick={() => setActiveSubmenu(null)}><ChevronLeft size={16} />Kembali</button>
            <div className="data-table-filter-title">Filter {standardItems.find((item) => item.id === activeSubmenu)?.label}</div>
            {standardItems.find((item) => item.id === activeSubmenu)?.content}
          </div>}
        </> : <>
          <div className="collection-office-filter-heading">
            <strong>Filter</strong>
            <Button type="button" variant="ghost" size="sm" onClick={reset} disabled={activeCount === 0}><RotateCcw size={13} /> Reset</Button>
          </div>
          <div className="collection-office-filter-field">
            <Label htmlFor="collection-filter-location">Wilayah / kantor</Label>
            <FilterMenuSelect id="collection-filter-location" ariaLabel="Pilih semua kantor, Korwil, atau kantor cabang" value={selectedFilter} options={locationOptions} onValueChange={updateFilter} />
          </div>
          {children && <div className="collection-filter-additional">{children}</div>}
        </>}
      </PopoverContent>
    </Popover>
  )
}
