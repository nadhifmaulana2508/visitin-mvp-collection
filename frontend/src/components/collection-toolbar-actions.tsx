import { ArrowLeft, ClipboardClock, Search } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'

type CollectionSearchPopoverProps = {
  value: string
  onChange: (value: string) => void
  label: string
  placeholder: string
}

export function CollectionSearchPopover({ value, onChange, label, placeholder }: CollectionSearchPopoverProps) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant={value ? 'secondary' : 'outline'}
          size="icon"
          className="collection-toolbar-icon"
          aria-label={label}
          title={label}
        >
          <Search size={15} />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" sideOffset={7} className="collection-search-popover">
        <Search size={15} aria-hidden="true" />
        <Input autoFocus value={value} onChange={(event) => onChange(event.target.value)} placeholder={placeholder} aria-label={label} />
      </PopoverContent>
    </Popover>
  )
}

export function CollectionReportToggle({ view }: { view: 'list' | 'recap' }) {
  const isList = view === 'list'
  const label = isList ? 'Buka rekap kunjungan PH' : 'Kembali ke daftar PH'
  const href = isList ? '/collection/hapus-buku/kunjungan' : '/collection/hapus-buku'

  return (
    <Button asChild type="button" variant="outline" size="icon" className="collection-toolbar-icon">
      <Link to={href} aria-label={label} title={label}>
        {isList ? <ClipboardClock size={15} /> : <ArrowLeft size={15} />}
      </Link>
    </Button>
  )
}
