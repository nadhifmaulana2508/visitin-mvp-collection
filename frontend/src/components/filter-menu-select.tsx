import { Fragment, type ReactNode } from 'react'
import { Check, ChevronDown } from 'lucide-react'
import { cn } from 'cn'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'

export type FilterMenuSelectOption = {
  value: string
  label: ReactNode
  group?: string
  inset?: boolean
}

type FilterMenuSelectProps = {
  id?: string
  value: string
  options: FilterMenuSelectOption[]
  onValueChange: (value: string) => void
  ariaLabel: string
  placeholder?: string
  className?: string
  contentClassName?: string
  disabled?: boolean
  inline?: boolean
}

export function FilterMenuSelect({
  id,
  value,
  options,
  onValueChange,
  ariaLabel,
  placeholder = 'Pilih…',
  className,
  contentClassName,
  disabled = false,
  inline = false,
}: FilterMenuSelectProps) {
  const selectedOption = options.find((option) => option.value === value)

  if (inline) {
    return (
      <div className={cn('filter-menu-select-options', contentClassName)} role="group" aria-label={ariaLabel}>
        {options.map((option, index) => {
          const startsGroup = Boolean(option.group && option.group !== options[index - 1]?.group)
          return (
            <Fragment key={option.value}>
              {startsGroup && <div className="filter-menu-select-group">{option.group}</div>}
              <button type="button" disabled={disabled} aria-pressed={value === option.value} className={cn('filter-menu-select-option', value === option.value && 'is-selected', option.inset && 'filter-menu-select-option-inset')} onClick={() => onValueChange(option.value)}>
                <span>{option.label}</span>{value === option.value && <Check aria-hidden="true" size={15} />}
              </button>
            </Fragment>
          )
        })}
      </div>
    )
  }

  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button
          id={id}
          type="button"
          variant="outline"
          disabled={disabled}
          aria-label={ariaLabel}
          className={cn('filter-menu-select-trigger', className)}
        >
          <span className="filter-menu-select-value">{selectedOption?.label ?? placeholder}</span>
          <ChevronDown aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" sideOffset={4} className={cn('filter-menu-select-content', contentClassName)}>
        <DropdownMenuRadioGroup value={value} onValueChange={onValueChange}>
          {options.map((option, index) => {
            const startsGroup = Boolean(option.group && option.group !== options[index - 1]?.group)

            return (
              <Fragment key={option.value}>
                {startsGroup && index > 0 && <DropdownMenuSeparator />}
                {startsGroup && <DropdownMenuLabel>{option.group}</DropdownMenuLabel>}
                <DropdownMenuRadioItem
                  value={option.value}
                  className={cn('filter-menu-select-item', option.inset && 'filter-menu-select-item-inset')}
                >
                  {option.label}
                </DropdownMenuRadioItem>
              </Fragment>
            )
          })}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
