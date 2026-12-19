import { useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import { ArrowUpRight, Eye, EyeOff } from 'lucide-react'

export type VisitinKpiTrend = {
  direction: 'up' | 'down' | 'flat'
  icon: ReactNode
  label: ReactNode
  context?: ReactNode
  status?: ReactNode
  title?: string
  tone?: 'positive' | 'negative' | 'neutral'
}

export type VisitinKpiItem = {
  id?: string
  label: ReactNode
  value: ReactNode
  valueSize?: 'default' | 'compact'
  icon?: ReactNode
  trend?: VisitinKpiTrend
  description?: ReactNode
  onClick?: () => void
  active?: boolean
}

export type VisitinKpisProps = {
  items: VisitinKpiItem[]
  ariaLabel: string
  columns?: number
  className?: string
}

/** Standard reusable KPI strip for Visitin pages. */
export function VisitinKpis({ items, ariaLabel, columns, className }: VisitinKpisProps) {
  const style = { '--visitin-kpi-columns': columns ?? Math.max(items.length, 1) } as CSSProperties
  const preferenceKey = `visitin:kpis:hidden:${ariaLabel}`
  const [hidden, setHidden] = useState(() => {
    if (typeof window === 'undefined') return false
    try { return window.localStorage.getItem(preferenceKey) === 'true' } catch { return false }
  })
  useEffect(() => {
    try { window.localStorage.setItem(preferenceKey, String(hidden)) } catch { /* Storage can be unavailable in private browsing. */ }
  }, [hidden, preferenceKey])
  return (
    <div className="visitin-kpis-wrapper">
      <div className="visitin-kpis-toolbar">
        <button type="button" className="visitin-kpis-toggle" onClick={() => setHidden((current) => !current)} aria-expanded={!hidden} aria-label={hidden ? 'Tampilkan ringkasan KPI' : 'Sembunyikan ringkasan KPI'} title={hidden ? 'Tampilkan ringkasan KPI' : 'Sembunyikan ringkasan KPI'}>
          {hidden ? <Eye size={15} aria-hidden="true" /> : <EyeOff size={15} aria-hidden="true" />}
          <span>{hidden ? 'Tampilkan ringkasan' : 'Sembunyikan'}</span>
        </button>
      </div>
      {!hidden && <section className={['visitin-kpis', className].filter(Boolean).join(' ')} aria-label={ariaLabel} style={style}>
        {items.map(({ id, label, value, valueSize = 'default', icon, trend, description, onClick, active }, index) => {
        const content = <>
          <span className="visitin-kpi-copy">
            <span className="visitin-kpi-heading">
              {icon && <span className="visitin-kpi-icon" aria-hidden="true">{icon}</span>}
              <small>{label}</small>
              {onClick && <ArrowUpRight className="visitin-kpi-action-icon" size={15} aria-hidden="true" />}
            </span>
            <span className={`visitin-kpi-value-row${valueSize === 'compact' ? ' is-compact' : ''}`}>
              <strong>{value}</strong>
              {description && <small className="visitin-kpi-description">{description}</small>}
            </span>
            {trend && <span className="visitin-kpi-trend-row">
              {trend.status
                ? <small className="visitin-kpi-trend-status" title={trend.title}>{trend.status}</small>
                : <>
                  <span className={`visitin-kpi-trend visitin-kpi-trend-${trend.tone ?? 'neutral'}`} title={trend.title}>
                    {trend.icon && <span className="visitin-kpi-trend-icon" aria-hidden="true">{trend.icon}</span>}
                    <span>{trend.label}</span>
                  </span>
                  {trend.context && <small className="visitin-kpi-trend-context">{trend.context}</small>}
                </>}
            </span>}
          </span>
        </>
        const itemClassName = `visitin-kpi${onClick ? ' is-clickable' : ''}${active ? ' is-active' : ''}`
        return onClick
          ? <button type="button" className={itemClassName} key={id ?? `${String(label)}-${index}`} onClick={onClick} title={`Filter: ${String(label)}`} aria-pressed={Boolean(active)}>{content}</button>
          : <div className={itemClassName} key={id ?? `${String(label)}-${index}`}>{content}</div>
        })}
      </section>}
    </div>
  )
}

/** Backwards-compatible name for existing credit workflow pages. */
export const CreditWorkflowKpis = VisitinKpis
export type CreditWorkflowKpi = VisitinKpiItem
