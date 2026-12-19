import { useId } from 'react'
import {
  Area,
  AreaChart,
  CartesianGrid,
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
  XAxis,
  YAxis,
} from '@/components/ui/chart'

export type AreaChartDatum = Record<string, string | number | null | undefined>

export type AreaChartSeries = {
  dataKey: string
  type?: 'linear' | 'natural' | 'monotone' | 'step'
}

type AreaChartViewProps = {
  data: AreaChartDatum[]
  config: ChartConfig
  xAxisKey: string
  series: AreaChartSeries[]
  className?: string
  height?: number
  showLegend?: boolean
  formatXAxis?: (value: string | number) => string
}

/** Reusable shadcn-style area chart. Parent controls its data and series. */
export function AreaChartView({
  data,
  config,
  xAxisKey,
  series,
  className = '',
  height = 250,
  showLegend = false,
  formatXAxis,
}: AreaChartViewProps) {
  const gradientPrefix = `area-${useId().replace(/:/g, '')}`

  return (
    <ChartContainer config={config} className={`area-chart-view ${className}`} style={{ height }}>
      <AreaChart data={data} accessibilityLayer>
        <defs>
          {series.map(({ dataKey }) => (
            <linearGradient key={dataKey} id={`${gradientPrefix}-${dataKey}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor={`var(--color-${dataKey})`} stopOpacity={0.8} />
              <stop offset="95%" stopColor={`var(--color-${dataKey})`} stopOpacity={0.08} />
            </linearGradient>
          ))}
        </defs>
        <CartesianGrid vertical={false} />
        <XAxis
          dataKey={xAxisKey}
          tickLine={false}
          axisLine={false}
          tickMargin={8}
          minTickGap={28}
          tickFormatter={formatXAxis}
        />
        <YAxis tickLine={false} axisLine={false} width={38} />
        <ChartTooltip cursor={false} content={(props) => <ChartTooltipContent {...props} />} />
        {series.map(({ dataKey, type = 'natural' }) => (
          <Area
            key={dataKey}
            dataKey={dataKey}
            type={type}
            stroke={`var(--color-${dataKey})`}
            fill={`url(#${gradientPrefix}-${dataKey})`}
            strokeWidth={2}
            activeDot={{ r: 4 }}
          />
        ))}
        {showLegend && <ChartLegend content={<ChartLegendContent />} />}
      </AreaChart>
    </ChartContainer>
  )
}

export { AreaChartView as AreaChart }
