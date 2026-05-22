import { cn } from '../../lib/cn'
import { formatSignedPercent, metricTone, toneClassName, type ReportTranslate } from './reportShared'
import { useResponsiveSvgWidth } from './chartSvg'

export function ProfitStructureChart({
  items,
}: {
  items: Array<{ label: string; value: number; tone: 'default' | 'profit' | 'loss' | 'muted' }>
}) {
  const { containerRef, width } = useResponsiveSvgWidth(700)
  const height = 248
  const left = 28
  const right = 18
  const top = 20
  const bottom = 42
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
      <svg viewBox={`0 0 ${width} ${height}`} className="h-[248px] w-full rounded-lg bg-[hsl(var(--background)/0.16)]">
        <defs>
          <linearGradient id="profit-structure-profit" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="hsl(var(--tv-green) / 0.88)" />
            <stop offset="100%" stopColor="hsl(var(--tv-green) / 0.36)" />
          </linearGradient>
          <linearGradient id="profit-structure-loss" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="hsl(var(--tv-red) / 0.34)" />
            <stop offset="100%" stopColor="hsl(var(--tv-red) / 0.86)" />
          </linearGradient>
          <linearGradient id="profit-structure-default" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="hsl(var(--tv-blue))" />
            <stop offset="100%" stopColor="hsl(var(--tv-blue) / 0.42)" />
          </linearGradient>
        </defs>
        <line x1={left} x2={width - right} y1={zeroY} y2={zeroY} stroke="hsl(var(--foreground) / 0.20)" strokeDasharray="4 4" />
        {items.map((item, index) => {
          const x = left + index * (barWidth * 1.8) + barWidth * 0.4
          const y = item.value >= 0 ? top + ((maxValue - item.value) / span) * innerHeight : zeroY
          const rectHeight = Math.max(2, Math.abs(((item.value - 0) / span) * innerHeight))
          return (
            <g key={item.label}>
              <rect
                x={x}
                y={y}
                width={barWidth}
                height={rectHeight}
                rx={7}
                fill={
                  item.tone === 'profit'
                    ? 'url(#profit-structure-profit)'
                    : item.tone === 'loss'
                      ? 'url(#profit-structure-loss)'
                      : item.tone === 'muted'
                        ? fillByTone.muted
                        : 'url(#profit-structure-default)'
                }
              />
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
  t,
}: {
  benchmark: {
    buyHold: { max: number | null; current: number | null; min: number | null }
    strategy: { max: number | null; current: number | null; min: number | null }
  }
  t: ReportTranslate
}) {
  return (
    <div className="space-y-4">
      <BenchmarkBand
        label={t('report.chart.pnlBuyHold')}
        color="bg-[hsl(var(--tv-amber))]"
        t={t}
        values={benchmark.buyHold}
      />
      <BenchmarkBand
        label={t('report.chart.pnlStrategy')}
        color="bg-[hsl(var(--tv-blue))]"
        t={t}
        values={benchmark.strategy}
      />
    </div>
  )
}

function BenchmarkBand({
  color,
  label,
  t,
  values,
}: {
  color: string
  label: string
  t: ReportTranslate
  values: { max: number | null; current: number | null; min: number | null }
}) {
  const entries = [
    { label: t('report.chart.max'), value: values.max },
    { label: t('report.chart.current'), value: values.current },
    { label: t('report.chart.min'), value: values.min },
  ]

  return (
    <div className="rounded-lg border border-border/65 bg-[hsl(var(--surface-soft)/0.18)] p-3">
      <div className="mb-2.5 flex items-center gap-2.5">
        <div className={cn('h-3 w-3 rounded-full', color)} />
        <div className="text-[13px] font-medium text-foreground">{label}</div>
      </div>
      <div className="grid gap-2 md:grid-cols-3">
        {entries.map((entry) => (
          <div key={entry.label} className="rounded-lg border border-border/55 bg-[hsl(var(--surface-soft)/0.42)] px-3 py-2.5">
            <div className="text-[10px] uppercase tracking-[0.16em] text-muted-foreground">{entry.label}</div>
            <div className={cn('mt-1.5 text-base font-semibold', toneClassName[metricTone(entry.value)])}>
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
  t,
}: {
  averageLossPercent: number | null
  averageProfitPercent: number | null
  buckets: Array<{ label: string; lossCount: number; profitCount: number }>
  t: ReportTranslate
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
      <svg viewBox={`0 0 ${width} ${height}`} className="h-[260px] w-full rounded-lg bg-[hsl(var(--background)/0.16)]">
        <defs>
          <linearGradient id="distribution-profit" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="hsl(var(--tv-green) / 0.84)" />
            <stop offset="100%" stopColor="hsl(var(--tv-green) / 0.30)" />
          </linearGradient>
          <linearGradient id="distribution-loss" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="hsl(var(--tv-red) / 0.26)" />
            <stop offset="100%" stopColor="hsl(var(--tv-red) / 0.82)" />
          </linearGradient>
        </defs>
        {Array.from({ length: 4 }, (_, index) => {
          const y = top + (innerHeight / 3) * index
          return <line key={index} x1={left} x2={width - right} y1={y} y2={y} stroke="hsl(var(--border) / 0.34)" />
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
                fill="url(#distribution-profit)"
              />
              <rect
                x={x + step * 0.38}
                y={top + innerHeight - lossHeight}
                width={step * 0.34}
                height={lossHeight}
                rx={4}
                fill="url(#distribution-loss)"
              />
              <text x={x + step * 0.35} y={height - 14} textAnchor="middle" fill="hsl(var(--muted-foreground))" fontSize="11">
                {bucket.label}
              </text>
            </g>
          )
        })}
      </svg>
      <div className="mt-2.5 flex flex-wrap gap-2 text-xs">
        <LegendDot
          color="bg-[hsl(var(--tv-red))]"
          label={t('report.chart.averageLoss', {
            value: averageLossPercent === null ? '--' : formatSignedPercent(-averageLossPercent),
          })}
        />
        <LegendDot
          color="bg-[hsl(var(--tv-green))]"
          label={t('report.chart.averageProfit', {
            value: averageProfitPercent === null ? '--' : formatSignedPercent(averageProfitPercent),
          })}
        />
      </div>
    </div>
  )
}

export function WinLossDonut({
  breakeven,
  losses,
  t,
  total,
  wins,
}: {
  breakeven: number
  losses: number
  t: ReportTranslate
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
    <div className="flex flex-col items-center gap-4 md:flex-row md:justify-between">
      <div className="relative flex h-[196px] w-[196px] items-center justify-center">
        <svg viewBox="0 0 180 180" className="h-[180px] w-[180px] -rotate-90">
          <defs>
            <filter id="donut-soft-glow" x="-20%" y="-20%" width="140%" height="140%">
              <feGaussianBlur stdDeviation="1.2" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>
          <circle cx="90" cy="90" r={radius} fill="none" stroke="hsl(var(--border) / 0.42)" strokeWidth="18" />
          <circle
            cx="90"
            cy="90"
            r={radius}
            fill="none"
            stroke="hsl(var(--tv-green))"
            strokeWidth="18"
            strokeDasharray={`${winLength} ${circumference}`}
            strokeLinecap="round"
            filter="url(#donut-soft-glow)"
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
          <div className="text-sm text-muted-foreground">{t('report.metric.totalTrades')}</div>
        </div>
      </div>
      <div className="space-y-2 text-sm">
        <LegendRow color="bg-[hsl(var(--tv-green))]" label={t('report.chart.wins')} value={t('report.chart.tradeCount', { count: wins })} suffix={`${winPercent.toFixed(2)}%`} />
        <LegendRow color="bg-[hsl(var(--tv-red))]" label={t('report.chart.losses')} value={t('report.chart.tradeCount', { count: losses })} suffix={`${lossPercent.toFixed(2)}%`} />
        <LegendRow color="bg-[hsl(var(--tv-amber))]" label={t('report.chart.breakEven')} value={t('report.chart.tradeCount', { count: breakeven })} suffix={`${breakEvenPercent.toFixed(2)}%`} />
      </div>
    </div>
  )
}

function LegendDot({ color, label }: { color: string; label: string }) {
  return (
    <div className="inline-flex items-center gap-2 rounded-md border border-border/65 bg-[hsl(var(--surface-soft)/0.42)] px-2.5 py-1.5 text-muted-foreground">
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
    <div className="grid min-w-[260px] grid-cols-[16px_1fr_auto_auto] items-center gap-2.5 rounded-lg border border-border/65 bg-[hsl(var(--surface-soft)/0.44)] px-3 py-2.5">
      <div className={cn('h-3 w-3 rounded-full', color)} />
      <div className="text-foreground">{label}</div>
      <div className="text-muted-foreground">{value}</div>
      <div className="text-foreground">{suffix}</div>
    </div>
  )
}
