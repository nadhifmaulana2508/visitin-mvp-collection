import { useId } from 'react'
import { Area, AreaChart, ResponsiveContainer, Tooltip } from 'recharts'
import type { VisitinKpiChartPoint, VisitinKpiTrend } from '@/components/visitin-kpis'

export function VisitinKpiSparkline({ points, tone, label }: { points: VisitinKpiChartPoint[]; tone?: VisitinKpiTrend['tone']; label: string }) {
  const color = tone === 'positive' ? '#188a35' : tone === 'negative' ? '#d12f27' : '#737373'
  const gradientId = `kpi-area-${useId().replace(/:/g, '')}`
  return <div className="visitin-kpi-sparkline" role="img" aria-label={`Tren ${label}`} style={{ '--kpi-chart-color': color, '--kpi-chart-fill': `${color}22` } as React.CSSProperties}>
    <ResponsiveContainer width="100%" height="100%">
      <AreaChart data={points} margin={{ top: 5, right: 4, bottom: 2, left: 4 }}>
        <defs><linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={color} stopOpacity={0.28} /><stop offset="100%" stopColor={color} stopOpacity={0.02} /></linearGradient></defs>
        <Tooltip
          cursor={{ stroke: color, strokeOpacity: 0.2, strokeDasharray: '3 3' }}
          content={({ active, payload }) => active && payload?.length ? <div className="visitin-kpi-chart-tooltip"><small>{String(payload[0].payload.label)}</small><strong>{payload[0].payload.formattedValue || Number(payload[0].value).toLocaleString('id-ID')}</strong></div> : null}
        />
        <Area dataKey="value" type="monotone" stroke={color} strokeWidth={2} fill={`url(#${gradientId})`} activeDot={{ r: 3, fill: color, stroke: 'var(--card)', strokeWidth: 1.5 }} isAnimationActive={false} />
      </AreaChart>
    </ResponsiveContainer>
  </div>
}
