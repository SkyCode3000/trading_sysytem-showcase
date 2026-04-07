import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { cn } from '../../lib/cn'
import { formatSignedPercent, metricTone, toneClassName } from './reportShared'

export type OverviewLayers = {
  equity: boolean
  buyHold: boolean
  pnlBars: boolean
  drawdown: boolean
}

const MIN_SVG_WIDTH = 320

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value))

const niceStep = (rawStep: number) => {
  if (!Number.isFinite(rawStep) || rawStep <= 0) return 1
  const magnitude = 10 ** Math.floor(Math.log10(rawStep))
  const normalized = rawStep / magnitude
  if (normalized <= 1) return magnitude
  if (normalized <= 2) return 2 * magnitude
  if (normalized <= 5) return 5 * magnitude
  return 10 * magnitude
}

const buildNiceScale = (values: number[], desiredTickCount = 5) => {
  const finiteValues = values.filter((value) => Number.isFinite(value))
  const rawMin = finiteValues.length ? Math.min(...finiteValues, 0) : -5
  const rawMax = finiteValues.length ? Math.max(...finiteValues, 0) : 5
  const span = Math.max(1, rawMax - rawMin)
  const padding = span * 0.08
  const min = rawMin - padding
  const max = rawMax + padding
  const step = niceStep((max - min) / Math.max(2, desiredTickCount - 1))
  const niceMin = Math.floor(min / step) * step
  const niceMax = Math.ceil(max / step) * step
  const ticks: number[] = []
  for (let value = niceMin; value <= niceMax + step * 0.5; value += step) {
    ticks.push(Number(value.toFixed(10)))
  }
  return {
    min: niceMin,
    max: niceMax,
    ticks,
  }
}

function useResponsiveSvgWidth(fallbackWidth: number) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const [width, setWidth] = useState(fallbackWidth)

  useEffect(() => {
    const element = containerRef.current
    if (!element) return

    const updateWidth = (nextWidth: number) => {
      if (!Number.isFinite(nextWidth) || nextWidth <= 0) return
      setWidth(Math.max(MIN_SVG_WIDTH, Math.round(nextWidth)))
    }

    updateWidth(element.getBoundingClientRect().width)
    if (typeof ResizeObserver === 'undefined') return

    const observer = new ResizeObserver((entries) => {
      const entry = entries[0]
      if (!entry) return
      updateWidth(entry.contentRect.width)
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [fallbackWidth])

  return { containerRef, width }
}

export function OverviewChart({
  layers,
  times,
  equityPercent,
  buyHoldPercent,
  drawdownPercent,
  pnlDeltaPercent,
}: {
  layers: OverviewLayers
  times: number[]
  equityPercent: number[]
  buyHoldPercent: number[]
  drawdownPercent: number[]
  pnlDeltaPercent: number[]
}) {
  const clipPathId = useId()
  const { containerRef, width } = useResponsiveSvgWidth(1000)
  const height = 360
  const left = 18
  const right = 70
  const top = 16
  const bottom = 34
  const innerWidth = width - left - right
  const innerHeight = height - top - bottom
  const seriesLength = Math.min(
    times.length,
    equityPercent.length || times.length,
    buyHoldPercent.length || times.length,
    drawdownPercent.length || times.length,
    pnlDeltaPercent.length || times.length
  )
  const alignedTimes = times.slice(0, seriesLength)
  const alignedEquity = equityPercent.slice(0, seriesLength)
  const alignedBuyHold = buyHoldPercent.slice(0, seriesLength)
  const alignedDrawdown = drawdownPercent.slice(0, seriesLength)
  const alignedPnlBars = pnlDeltaPercent.slice(0, seriesLength)
  const visibleValues = [
    0,
    ...(layers.equity ? alignedEquity : []),
    ...(layers.buyHold ? alignedBuyHold : []),
    ...(layers.drawdown ? alignedDrawdown : []),
    ...(layers.pnlBars ? alignedPnlBars : []),
  ]
  const { min: minValue, max: maxValue, ticks: yTickValues } = buildNiceScale(visibleValues, 5)
  const span = maxValue - minValue || 1
  const zeroY = top + ((maxValue - 0) / span) * innerHeight

  const xAt = (index: number) => {
    if (alignedTimes.length <= 1) return left + innerWidth / 2
    return left + (index / (alignedTimes.length - 1)) * innerWidth
  }
  const yAt = (value: number) => top + ((maxValue - value) / span) * innerHeight
  const pathOf = (values: number[]) =>
    values
      .slice(0, alignedTimes.length)
      .map((value, index) => `${index === 0 ? 'M' : 'L'} ${xAt(index).toFixed(2)} ${yAt(value).toFixed(2)}`)
      .join(' ')

  const yTicks = yTickValues.map((value) => ({ value, y: yAt(value) }))
  const tickCount = Math.min(Math.max(2, Math.floor(innerWidth / 160)), Math.max(1, alignedTimes.length))
  const xTickFormatter = useMemo(() => {
    const first = alignedTimes[0]
    const last = alignedTimes[alignedTimes.length - 1]
    const spanMs = typeof first === 'number' && typeof last === 'number' ? Math.max(0, last - first) : 0
    return new Intl.DateTimeFormat(
      'en-US',
      spanMs <= 120 * 24 * 60 * 60 * 1000
        ? { month: 'short', day: 'numeric' }
        : { month: 'short', year: 'numeric' }
    )
  }, [alignedTimes])
  const xTicks = Array.from({ length: tickCount }, (_, index) => {
    const position =
      alignedTimes.length <= 1 ? 0 : Math.round((index / Math.max(1, tickCount - 1)) * (alignedTimes.length - 1))
    return {
      x: xAt(position),
      label: alignedTimes[position] ? xTickFormatter.format(new Date(alignedTimes[position])) : '',
    }
  }).filter((tick, index, array) => tick.label && (index === 0 || tick.label !== array[index - 1].label))
  const barWidth = alignedTimes.length > 0 ? Math.max(3, Math.min(12, innerWidth / Math.max(alignedTimes.length, 44))) : 6
  const endLabels = [
    layers.buyHold && alignedBuyHold.length > 0
      ? { key: 'buyHold', value: alignedBuyHold[alignedBuyHold.length - 1], color: 'hsl(var(--tv-amber))' }
      : null,
    layers.equity && alignedEquity.length > 0
      ? { key: 'equity', value: alignedEquity[alignedEquity.length - 1], color: 'hsl(var(--tv-green))' }
      : null,
    layers.drawdown && alignedDrawdown.length > 0
      ? { key: 'drawdown', value: alignedDrawdown[alignedDrawdown.length - 1], color: 'hsl(var(--tv-red))' }
      : null,
  ]
    .filter((entry): entry is { key: string; value: number; color: string } => Boolean(entry))
    .sort((leftLabel, rightLabel) => yAt(leftLabel.value) - yAt(rightLabel.value))
    .map((entry, index, array) => {
      const previousY = index > 0 ? array[index - 1]!.value : null
      const baseY = yAt(entry.value)
      const resolvedY =
        previousY === null ? baseY : Math.max(baseY, yAt(previousY) + 18)
      return { ...entry, y: clamp(resolvedY, top + 12, height - bottom - 10) }
    })

  return (
    <div ref={containerRef} className="w-full">
      <svg viewBox={`0 0 ${width} ${height}`} className="h-[360px] w-full rounded-[14px] bg-[linear-gradient(180deg,hsl(var(--surface-soft)/0.28),hsl(var(--surface-soft)/0.1))]">
        <defs>
          <linearGradient id="strategy-report-dd-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="hsl(var(--tv-red) / 0.14)" />
            <stop offset="100%" stopColor="hsl(var(--tv-red) / 0.02)" />
          </linearGradient>
          <linearGradient id="strategy-report-equity-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="hsl(var(--tv-green) / 0.16)" />
            <stop offset="100%" stopColor="hsl(var(--tv-green) / 0.01)" />
          </linearGradient>
          <clipPath id={clipPathId}>
            <rect x={left} y={top} width={innerWidth} height={innerHeight} rx="10" />
          </clipPath>
        </defs>

        {yTicks.map((tick) => (
          <g key={tick.value}>
            <line x1={left} x2={width - right} y1={tick.y} y2={tick.y} stroke="hsl(var(--border) / 0.42)" />
            <text x={width - right + 10} y={tick.y + 4} fill="hsl(var(--muted-foreground))" fontSize="11">
              {formatSignedPercent(tick.value, 0)}
            </text>
          </g>
        ))}

        <line x1={width - right} x2={width - right} y1={top} y2={height - bottom} stroke="hsl(var(--border) / 0.52)" />
        <line x1={left} x2={width - right} y1={zeroY} y2={zeroY} stroke="hsl(var(--foreground) / 0.18)" strokeDasharray="4 4" />

        <g clipPath={`url(#${clipPathId})`}>
          {layers.drawdown && alignedDrawdown.length > 0 ? (
            <path
              d={`${pathOf(alignedDrawdown)} L ${xAt(alignedDrawdown.length - 1)} ${yAt(minValue)} L ${xAt(0)} ${yAt(minValue)} Z`}
              fill="url(#strategy-report-dd-fill)"
              opacity={0.78}
            />
          ) : null}

          {layers.equity && alignedEquity.length > 1 ? (
            <path
              d={`${pathOf(alignedEquity)} L ${xAt(alignedEquity.length - 1)} ${zeroY} L ${xAt(0)} ${zeroY} Z`}
              fill="url(#strategy-report-equity-fill)"
              opacity={0.45}
            />
          ) : null}

          {layers.pnlBars
            ? alignedPnlBars.map((value, index) => {
              const x = xAt(index) - barWidth / 2
              const y = value >= 0 ? yAt(value) : zeroY
              const rectHeight = Math.max(2, Math.abs(yAt(value) - zeroY))
              return (
                <rect
                  key={`pnl-bar-${index}`}
                  x={x}
                  y={y}
                  width={barWidth}
                  height={rectHeight}
                  rx={2}
                  fill={value >= 0 ? 'hsl(var(--tv-green) / 0.32)' : 'hsl(var(--tv-red) / 0.34)'}
                />
              )
            })
            : null}

          {layers.buyHold && alignedBuyHold.length > 0 ? (
            <path d={pathOf(alignedBuyHold)} fill="none" stroke="hsl(var(--tv-amber) / 0.88)" strokeWidth={2} />
          ) : null}
          {layers.equity && alignedEquity.length > 0 ? (
            <path d={pathOf(alignedEquity)} fill="none" stroke="hsl(var(--tv-green))" strokeWidth={2.4} />
          ) : null}
          {layers.drawdown && alignedDrawdown.length > 0 ? (
            <path d={pathOf(alignedDrawdown)} fill="none" stroke="hsl(var(--tv-red))" strokeWidth={2.1} />
          ) : null}
        </g>

        {xTicks.map((tick, index) => (
          <text key={`${tick.label}-${index}`} x={tick.x} y={height - 12} textAnchor="middle" fill="hsl(var(--muted-foreground))" fontSize="11">
            {tick.label}
          </text>
        ))}

        {endLabels.map((label) => (
          <g key={label.key}>
            <rect
              x={width - right + 6}
              y={label.y - 9}
              width={58}
              height={18}
              rx={7}
              fill={label.color}
              opacity={0.9}
            />
            <text x={width - right + 35} y={label.y + 4} textAnchor="middle" fill="white" fontSize="10" fontWeight="600">
              {formatSignedPercent(label.value, 1)}
            </text>
          </g>
        ))}
      </svg>
    </div>
  )
}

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
