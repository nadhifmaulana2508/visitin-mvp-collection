import { createContext, useContext, type CSSProperties, type ReactNode } from 'react'
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  type TooltipContentProps,
} from 'recharts'

export type ChartConfig = Record<string, {
  label?: ReactNode
  color?: string
  theme?: { light: string; dark: string }
}>

type ChartContextValue = { config: ChartConfig }
const ChartContext = createContext<ChartContextValue | null>(null)

function useChart() {
  const context = useContext(ChartContext)
  if (!context) throw new Error('Komponen chart harus berada di dalam ChartContainer.')
  return context
}

function chartCss(config: ChartConfig, id: string) {
  const declarations = Object.entries(config).flatMap(([key, item]) => {
    const light = item.theme?.light || item.color
    const dark = item.theme?.dark || item.color
    if (!light && !dark) return []
    return [
      `[data-chart="${id}"] {${light ? `--color-${key}: ${light};` : ''}}`,
      `.dark [data-chart="${id}"] {${dark ? `--color-${key}: ${dark};` : ''}}`,
    ]
  })
  return declarations.join('\n')
}

export function ChartContainer({
  id,
  config,
  className = '',
  style,
  children,
}: {
  id?: string
  config: ChartConfig
  className?: string
  style?: CSSProperties
  children: ReactNode
}) {
  const chartId = id || `chart-${Math.random().toString(36).slice(2, 9)}`
  return <ChartContext.Provider value={{ config }}>
    <div className={`chart-container ${className}`} data-chart={chartId} style={style}>
      <style>{chartCss(config, chartId)}</style>
      <ResponsiveContainer>{children as never}</ResponsiveContainer>
    </div>
  </ChartContext.Provider>
}

export function ChartTooltip(props: React.ComponentProps<typeof Tooltip>) {
  return <Tooltip {...props} />
}

export function ChartTooltipContent({
  active,
  payload,
  label,
  indicator = 'dot',
}: TooltipContentProps & { indicator?: 'dot' | 'line' | 'dashed' }) {
  const { config } = useChart()
  if (!active || !payload?.length) return null
  return <div className="chart-tooltip-content">
    {label != null && <div className="chart-tooltip-label">{String(label)}</div>}
    <div className="chart-tooltip-items">
      {payload.map((entry, index) => {
        const key = String(entry.dataKey || entry.name || index)
        const item = config[key]
        const color = entry.color || entry.fill || entry.stroke || `var(--color-${key})`
        return <div className="chart-tooltip-item" key={`${key}-${index}`}>
          <span className={`chart-tooltip-indicator is-${indicator}`} style={{ '--chart-indicator-color': color } as CSSProperties} />
          <span className="chart-tooltip-name">{item?.label || entry.name || key}</span>
          <span className="chart-tooltip-value">{typeof entry.value === 'number' ? entry.value.toLocaleString('id-ID') : String(entry.value ?? '—')}</span>
        </div>
      })}
    </div>
  </div>
}

export function ChartLegend(props: React.ComponentProps<typeof Legend>) {
  return <Legend {...props} />
}

export function ChartLegendContent({ payload }: { payload?: Array<{ value?: string; dataKey?: string; color?: string }> }) {
  const { config } = useChart()
  if (!payload?.length) return null
  return <div className="chart-legend-content">
    {payload.map((entry, index) => {
      const key = String(entry.dataKey || entry.value || index)
      return <span className="chart-legend-item" key={`${key}-${index}`}>
        <i style={{ backgroundColor: entry.color || `var(--color-${key})` }} />
        {config[key]?.label || entry.value || key}
      </span>
    })}
  </div>
}

export { Area, AreaChart, Bar, BarChart, CartesianGrid, XAxis, YAxis }
