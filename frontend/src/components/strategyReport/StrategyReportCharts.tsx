import { useId, useMemo } from 'react'
import { useResponsiveSvgWidth } from './chartSvg'
import {
  buildOverviewChartModel,
  type OverviewLayers,
} from './overviewChartModel'
import { formatSignedPercent } from './reportShared'

export {
  BenchmarkingCard,
  DistributionChart,
  ProfitStructureChart,
  WinLossDonut,
} from './StrategyReportMetricCharts'

export type { OverviewLayers } from './overviewChartModel'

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
  const {
    height,
    left,
    right,
    top,
    bottom,
    innerWidth,
    innerHeight,
    minValue,
    zeroY,
    alignedEquity,
    alignedBuyHold,
    alignedDrawdown,
    alignedPnlBars,
    yTicks,
    xTicks,
    barWidth,
    endLabels,
    xAt,
    yAt,
    pathOf,
  } = useMemo(
    () =>
      buildOverviewChartModel({
        layers,
        times,
        equityPercent,
        buyHoldPercent,
        drawdownPercent,
        pnlDeltaPercent,
        width,
      }),
    [buyHoldPercent, drawdownPercent, equityPercent, layers, pnlDeltaPercent, times, width]
  )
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
