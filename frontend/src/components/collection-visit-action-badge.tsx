import { CalendarClock, CheckCircle2, HeartPulse, Landmark, MapPin, PhoneCall, PhoneOff, ShieldAlert, ShieldX, type LucideIcon } from 'lucide-react'
import { PillBadge } from '@/components/ui/badge'

const actionBadgeStyles: Record<string, { tone: 'neutral' | 'info' | 'warning' | 'success' | 'danger'; icon: LucideIcon }> = {
  ALM: { tone: 'danger', icon: ShieldX },
  PBD: { tone: 'danger', icon: ShieldAlert },
  KSS: { tone: 'warning', icon: ShieldAlert },
  BCN: { tone: 'warning', icon: ShieldAlert },
  SKT: { tone: 'warning', icon: HeartPulse },
  JJA: { tone: 'info', icon: Landmark },
  JJJ: { tone: 'info', icon: Landmark },
  RES: { tone: 'info', icon: CalendarClock },
  HPR: { tone: 'danger', icon: ShieldAlert },
  PTP: { tone: 'info', icon: PhoneCall },
  PET: { tone: 'info', icon: PhoneCall },
  PPK: { tone: 'success', icon: CheckCircle2 },
  LNS: { tone: 'success', icon: CheckCircle2 },
  FRD: { tone: 'danger', icon: ShieldX },
  ARA: { tone: 'warning', icon: MapPin },
  CRA: { tone: 'warning', icon: ShieldAlert },
  PHD: { tone: 'warning', icon: MapPin },
  RKS: { tone: 'warning', icon: MapPin },
  SKP: { tone: 'warning', icon: PhoneOff },
  TPG: { tone: 'neutral', icon: CalendarClock },
}

export function CollectionVisitActionBadge({ code }: { code: string | null | undefined }) {
  const normalized = code?.trim().toUpperCase() || ''
  const style = actionBadgeStyles[normalized] ?? { tone: 'neutral' as const, icon: CalendarClock }
  const Icon = style.icon
  return <PillBadge tone={style.tone} icon={<Icon size={13} />} title={normalized ? `Hasil tindakan ${normalized}` : 'Kode tindakan tidak tersedia'}>{normalized || '—'}</PillBadge>
}
