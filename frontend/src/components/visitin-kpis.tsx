import type { CSSProperties, ReactNode } from 'react'

export type VisitinKpiTrend = {
  direction: 'up' | 'down' | 'flat'
  icon: ReactNode
  label: ReactNode
  context?: ReactNode
  title?: string
  tone?: 'positive' | 'negative' | 'neutral'
}

export type VisitinKpiItem = {
  id?: string
  label: ReactNode
  value: ReactNode
  icon?: ReactNode
  trend?: VisitinKpiTrend
  description?: ReactNode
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
  return (
    <section className={['visitin-kpis', className].filter(Boolean).join(' ')} aria-label={ariaLabel} style={style}>
      {items.map(({ id, label, value, icon, trend, description }, index) => (
        <div className="visitin-kpi" key={id ?? `${String(label)}-${index}`}>
          <span className="visitin-kpi-copy">
            <span className="visitin-kpi-heading">
              {icon && <span className="visitin-kpi-icon" aria-hidden="true">{icon}</span>}
              <small>{label}</small>
              {trend && <span className={`visitin-kpi-trend visitin-kpi-trend-${trend.tone ?? 'neutral'}`} title={trend.title} aria-label={trend.title}>
                {trend.icon && <span className="visitin-kpi-trend-icon" aria-hidden="true">{trend.icon}</span>}
                <span>{trend.label}</span>
              </span>}
            </span>
            <span className="visitin-kpi-value-row">
              <strong>{value}</strong>
              {description && <small className="visitin-kpi-description">{description}</small>}
              {trend?.context && <small className="visitin-kpi-trend-context">{trend.context}</small>}
            </span>
          </span>
        </div>
      ))}
    </section>
  )
}

/** Backwards-compatible name for existing credit workflow pages. */
export const CreditWorkflowKpis = VisitinKpis
export type CreditWorkflowKpi = VisitinKpiItem
