import { useId, useMemo } from 'react'
import { buildNiceScale, clamp, useResponsiveSvgWidth } from './chartSvg'
import { formatSignedPercent } from './reportShared'

export {
  BenchmarkingCard,
  DistributionChart,
  ProfitStructureChart,
  WinLossDonut,
} from './StrategyReportMetricCharts'

export type OverviewLayers = {
  equity: boolean
  buyHold: boolean
  pnlBars: boolean
  drawdown: boolean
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
