import type { ReactNode } from 'react'
import { RotateCcw, SlidersHorizontal } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { FilterMenuSelect } from '@/components/filter-menu-select'
import type { PhKorwilOption, PhOfficeOption } from '@/lib/collection-ph-api'

type CollectionOfficeFilterProps = {
  korwils: PhKorwilOption[]
  offices: PhOfficeOption[]
  korwilValue: string
  officeValue: string
  additionalActiveCount?: number
  panelClassName?: string
  open?: boolean
  onOpenChange?: (open: boolean) => void
  children?: ReactNode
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
  open,
  onOpenChange,
  children,
  onKorwilChange,
  onOfficeChange,
  onResetAdditional,
}: CollectionOfficeFilterProps) {
  const hasOfficeFilter = officeValue !== 'all'
  const hasLocationFilter = hasOfficeFilter || korwilValue !== 'all'
  const selectedFilter = hasOfficeFilter
    ? `office:${officeValue}`
    : korwilValue !== 'all'
      ? `korwil:${korwilValue}`
      : 'all'
  const activeCount = Number(hasLocationFilter) + additionalActiveCount
  const ungroupedOffices = offices.filter((office) => !office.korwil || !korwils.some((korwil) => korwil.key === office.korwil))
  const locationOptions = [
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

  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>
        <Button type="button" variant="outline" className="collection-office-filter-trigger" aria-label="Buka filter" title="Filter">
          <SlidersHorizontal size={14} />
          <span className="sr-only">Filter</span>
          {activeCount > 0 && <Badge variant="secondary">{activeCount}</Badge>}
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        sideOffset={7}
        className={`collection-office-filter-panel ${panelClassName}`.trim()}
        onInteractOutside={(event) => {
          if (event.target instanceof Element && event.target.closest('[data-slot="dropdown-menu-content"], [data-slot="select-content"]')) event.preventDefault()
        }}
      >
        <div className="collection-office-filter-heading">
          <strong>Filter</strong>
          <Button type="button" variant="ghost" size="sm" onClick={reset} disabled={activeCount === 0}>
            <RotateCcw size={13} /> Reset
          </Button>
        </div>
        <div className="collection-office-filter-field">
          <Label htmlFor="collection-filter-location">Wilayah / kantor</Label>
          <FilterMenuSelect
            id="collection-filter-location"
            ariaLabel="Pilih semua kantor, Korwil, atau kantor cabang"
            value={selectedFilter}
            options={locationOptions}
            onValueChange={updateFilter}
          />
        </div>
        {children && <div className="collection-filter-additional">{children}</div>}
      </PopoverContent>
    </Popover>
  )
}
