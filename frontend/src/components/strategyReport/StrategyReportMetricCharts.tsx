import { cn } from '../../lib/cn'
import { formatSignedPercent, metricTone, toneClassName } from './reportShared'
import { useResponsiveSvgWidth } from './chartSvg'

export function ProfitStructureChart({
  items,
}: {
  items: Array<{ label: string; value: number; tone: 'default' | 'profit' | 'loss' | 'muted' }>
}) {
  const { containerRef, width } = useResponsiveSvgWidth(700)
  const height = 280
  const left = 28
  const right = 18
  const top = 20
  const bottom = 48
  const innerWidth = width - left - right
  const innerHeight = height - top - bottom
  const minValue = Math.min(0, ...items.map((item) => item.value))
  const maxValue = Math.max(0, ...items.map((item) => item.value))
  const span = maxValue - minValue || 1
  const zeroY = top + ((maxValue - 0) / span) * innerHeight
  const barWidth = innerWidth / Math.max(1, items.length * 1.8)

  const fillByTone = {
    default: 'hsl(var(--tv-blue))',
    profit: 'hsl(var(--tv-green))',
    loss: 'hsl(var(--tv-red))',
    muted: 'hsl(var(--muted-foreground))',
  } as const

  return (
    <div ref={containerRef} className="w-full">
      <svg viewBox={`0 0 ${width} ${height}`} className="h-[280px] w-full">
        <line x1={left} x2={width - right} y1={zeroY} y2={zeroY} stroke="hsl(var(--foreground) / 0.22)" strokeDasharray="4 4" />
        {items.map((item, index) => {
          const x = left + index * (barWidth * 1.8) + barWidth * 0.4
          const y = item.value >= 0 ? top + ((maxValue - item.value) / span) * innerHeight : zeroY
          const rectHeight = Math.max(2, Math.abs(((item.value - 0) / span) * innerHeight))
          return (
            <g key={item.label}>
              <rect x={x} y={y} width={barWidth} height={rectHeight} rx={8} fill={fillByTone[item.tone]} />
              <text x={x + barWidth / 2} y={height - 18} textAnchor="middle" fill="hsl(var(--muted-foreground))" fontSize="12">
                {item.label}
              </text>
            </g>
          )
        })}
      </svg>
    </div>
  )
}

export function BenchmarkingCard({
  benchmark,
}: {
  benchmark: {
    buyHold: { max: number | null; current: number | null; min: number | null }
    strategy: { max: number | null; current: number | null; min: number | null }
  }
}) {
  return (
    <div className="space-y-4">
      <BenchmarkBand
        label="P&L for buy & hold"
        color="bg-[hsl(var(--tv-amber))]"
        values={benchmark.buyHold}
      />
      <BenchmarkBand
        label="P&L for strategy"
        color="bg-[hsl(var(--tv-blue))]"
        values={benchmark.strategy}
      />
    </div>
  )
}

function BenchmarkBand({
  color,
  label,
  values,
}: {
  color: string
  label: string
  values: { max: number | null; current: number | null; min: number | null }
}) {
  const entries = [
    { label: 'Max', value: values.max },
    { label: 'Current', value: values.current },
    { label: 'Min', value: values.min },
  ]

  return (
    <div className="rounded-[14px] border border-border/70 bg-[hsl(var(--surface-soft)/0.28)] p-4">
      <div className="mb-3 flex items-center gap-3">
        <div className={cn('h-3 w-3 rounded-full', color)} />
        <div className="text-sm font-medium text-foreground">{label}</div>
      </div>
      <div className="grid gap-3 md:grid-cols-3">
        {entries.map((entry) => (
          <div key={entry.label} className="rounded-[10px] border border-border/60 bg-[hsl(var(--surface-soft)/0.48)] px-3 py-3">
            <div className="text-[11px] uppercase tracking-[0.18em] text-muted-foreground">{entry.label}</div>
            <div className={cn('mt-2 text-lg font-semibold', toneClassName[metricTone(entry.value)])}>
              {formatSignedPercent(entry.value)}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

export function DistributionChart({
  averageLossPercent,
  averageProfitPercent,
  buckets,
}: {
  averageLossPercent: number | null
  averageProfitPercent: number | null
  buckets: Array<{ label: string; lossCount: number; profitCount: number }>
}) {
  const { containerRef, width } = useResponsiveSvgWidth(700)
  const height = 280
  const left = 24
  const right = 16
  const top = 18
  const bottom = 48
  const innerWidth = width - left - right
  const innerHeight = height - top - bottom
  const maxCount = Math.max(1, ...buckets.map((bucket) => Math.max(bucket.lossCount, bucket.profitCount)))
  const step = innerWidth / Math.max(1, buckets.length)

  return (
    <div ref={containerRef}>
      <svg viewBox={`0 0 ${width} ${height}`} className="h-[280px] w-full">
        {Array.from({ length: 4 }, (_, index) => {
          const y = top + (innerHeight / 3) * index
          return <line key={index} x1={left} x2={width - right} y1={y} y2={y} stroke="hsl(var(--border) / 0.55)" />
        })}
        {buckets.map((bucket, index) => {
          const x = left + index * step + step * 0.12
          const profitHeight = (bucket.profitCount / maxCount) * innerHeight
          const lossHeight = (bucket.lossCount / maxCount) * innerHeight
          return (
            <g key={bucket.label}>
              <rect
                x={x}
                y={top + innerHeight - profitHeight}
                width={step * 0.34}
                height={profitHeight}
                rx={4}
                fill="hsl(var(--tv-green) / 0.75)"
              />
              <rect
                x={x + step * 0.38}
                y={top + innerHeight - lossHeight}
                width={step * 0.34}
                height={lossHeight}
                rx={4}
                fill="hsl(var(--tv-red) / 0.75)"
              />
              <text x={x + step * 0.35} y={height - 14} textAnchor="middle" fill="hsl(var(--muted-foreground))" fontSize="11">
                {bucket.label}
              </text>
            </g>
          )
        })}
      </svg>
      <div className="mt-4 flex flex-wrap gap-3 text-sm">
        <LegendDot
          color="bg-[hsl(var(--tv-red))]"
          label={`Average loss ${averageLossPercent === null ? '--' : formatSignedPercent(-averageLossPercent)}`}
        />
        <LegendDot
          color="bg-[hsl(var(--tv-green))]"
          label={`Average profit ${averageProfitPercent === null ? '--' : formatSignedPercent(averageProfitPercent)}`}
        />
      </div>
    </div>
  )
}

export function WinLossDonut({
  breakeven,
  losses,
  total,
  wins,
}: {
  breakeven: number
  losses: number
  total: number
  wins: number
}) {
  const radius = 62
  const circumference = 2 * Math.PI * radius
  const winLength = total > 0 ? (wins / total) * circumference : 0
  const lossLength = total > 0 ? (losses / total) * circumference : 0
  const breakEvenLength = Math.max(0, circumference - winLength - lossLength)
  const winPercent = total > 0 ? (wins / total) * 100 : 0
  const lossPercent = total > 0 ? (losses / total) * 100 : 0
  const breakEvenPercent = total > 0 ? (breakeven / total) * 100 : 0

  return (
    <div className="flex flex-col items-center gap-6 md:flex-row md:justify-between">
      <div className="relative flex h-[220px] w-[220px] items-center justify-center">
        <svg viewBox="0 0 180 180" className="h-[180px] w-[180px] -rotate-90">
          <circle cx="90" cy="90" r={radius} fill="none" stroke="hsl(var(--border) / 0.5)" strokeWidth="18" />
          <circle
            cx="90"
            cy="90"
            r={radius}
            fill="none"
            stroke="hsl(var(--tv-green))"
            strokeWidth="18"
            strokeDasharray={`${winLength} ${circumference}`}
            strokeLinecap="round"
          />
          <circle
            cx="90"
            cy="90"
            r={radius}
            fill="none"
            stroke="hsl(var(--tv-red))"
            strokeWidth="18"
            strokeDasharray={`${lossLength} ${circumference}`}
            strokeDashoffset={-winLength}
            strokeLinecap="round"
          />
          {breakEvenLength > 0 ? (
            <circle
              cx="90"
              cy="90"
              r={radius}
              fill="none"
              stroke="hsl(var(--tv-amber))"
              strokeWidth="18"
              strokeDasharray={`${breakEvenLength} ${circumference}`}
              strokeDashoffset={-(winLength + lossLength)}
              strokeLinecap="round"
            />
          ) : null}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
          <div className="text-3xl font-semibold text-foreground">{total}</div>
          <div className="text-sm text-muted-foreground">Total trades</div>
        </div>
      </div>
      <div className="space-y-3 text-sm">
        <LegendRow color="bg-[hsl(var(--tv-green))]" label="Wins" value={`${wins} trades`} suffix={`${winPercent.toFixed(2)}%`} />
        <LegendRow color="bg-[hsl(var(--tv-red))]" label="Losses" value={`${losses} trades`} suffix={`${lossPercent.toFixed(2)}%`} />
        <LegendRow color="bg-[hsl(var(--tv-amber))]" label="Break even" value={`${breakeven} trades`} suffix={`${breakEvenPercent.toFixed(2)}%`} />
      </div>
    </div>
  )
}

function LegendDot({ color, label }: { color: string; label: string }) {
  return (
    <div className="inline-flex items-center gap-2 rounded-full border border-border/70 bg-[hsl(var(--surface-soft)/0.48)] px-3 py-2 text-muted-foreground">
      <div className={cn('h-2.5 w-2.5 rounded-full', color)} />
      <span>{label}</span>
    </div>
  )
}

function LegendRow({
  color,
  label,
  suffix,
  value,
}: {
  color: string
  label: string
  suffix: string
  value: string
}) {
  return (
    <div className="grid min-w-[280px] grid-cols-[16px_1fr_auto_auto] items-center gap-3 rounded-[14px] border border-border/70 bg-[hsl(var(--surface-soft)/0.48)] px-3 py-3">
      <div className={cn('h-3 w-3 rounded-full', color)} />
      <div className="text-foreground">{label}</div>
      <div className="text-muted-foreground">{value}</div>
      <div className="text-foreground">{suffix}</div>
    </div>
  )
}
