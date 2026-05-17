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
    innerWidth,
    innerHeight,
    mainTickPrecision,
    zeroY,
    riskTop,
    riskHeight,
    pnlBaselineY,
    drawdownMin,
    alignedEquity,
    alignedBuyHold,
    alignedDrawdown,
    alignedPnlBars,
    yTicks,
    xTicks,
    barWidth,
    endLabels,
    xAt,
    pathOf,
    benchmarkPathOf,
    drawdownPathOf,
    drawdownYAt,
    pnlYAt,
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
  const hasMainSeries = (layers.equity && alignedEquity.length > 1) || (layers.buyHold && alignedBuyHold.length > 1)
  const showRiskStrip = (layers.drawdown && alignedDrawdown.length > 1) || (layers.pnlBars && alignedPnlBars.length > 1)
  const lastEquity = alignedEquity.at(-1)
  const lastBuyHold = alignedBuyHold.at(-1)
  const lastDrawdown = alignedDrawdown.at(-1)
  return (
    <div ref={containerRef} className="w-full">
      <svg viewBox={`0 0 ${width} ${height}`} className="h-[390px] w-full rounded-lg bg-[hsl(var(--background)/0.82)]">
        <defs>
          <linearGradient id="strategy-report-chart-bg" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="hsl(var(--surface-soft) / 0.3)" />
            <stop offset="100%" stopColor="hsl(var(--background) / 0.04)" />
          </linearGradient>
          <linearGradient id="strategy-report-dd-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="hsl(var(--tv-red) / 0.02)" />
            <stop offset="100%" stopColor="hsl(var(--tv-red) / 0.2)" />
          </linearGradient>
          <linearGradient id="strategy-report-equity-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="hsl(var(--tv-green) / 0.22)" />
            <stop offset="72%" stopColor="hsl(var(--tv-green) / 0.06)" />
            <stop offset="100%" stopColor="hsl(var(--tv-green) / 0)" />
          </linearGradient>
          <clipPath id={clipPathId}>
            <rect x={left} y={top} width={innerWidth} height={innerHeight + riskHeight + 36} rx="8" />
          </clipPath>
        </defs>

        <rect x={left} y={top} width={innerWidth} height={innerHeight} rx="8" fill="url(#strategy-report-chart-bg)" />
        <rect x={left} y={riskTop} width={innerWidth} height={riskHeight} rx="8" fill="hsl(var(--surface-soft) / 0.18)" />

        {yTicks.map((tick) => (
          <g key={tick.value}>
            <line x1={left} x2={width - right} y1={tick.y} y2={tick.y} stroke="hsl(var(--border) / 0.34)" />
            <text x={width - right + 10} y={tick.y + 4} fill="hsl(var(--muted-foreground))" fontSize="11">
              {formatSignedPercent(tick.value, mainTickPrecision)}
            </text>
          </g>
        ))}

        {xTicks.map((tick, index) => (
          <line key={`grid-${tick.label}-${index}`} x1={tick.x} x2={tick.x} y1={top} y2={riskTop + riskHeight} stroke="hsl(var(--border) / 0.22)" />
        ))}

        <line x1={width - right} x2={width - right} y1={top} y2={riskTop + riskHeight} stroke="hsl(var(--border) / 0.52)" />
        <line x1={left} x2={width - right} y1={zeroY} y2={zeroY} stroke="hsl(var(--foreground) / 0.24)" strokeDasharray="5 5" />
        <text x={left + 4} y={top + 16} fill="hsl(var(--muted-foreground))" fontSize="11" fontWeight="600">
          Performance, %
        </text>

        <g clipPath={`url(#${clipPathId})`}>
          {layers.equity && alignedEquity.length > 1 ? (
            <path
              d={`${pathOf(alignedEquity)} L ${xAt(alignedEquity.length - 1)} ${zeroY} L ${xAt(0)} ${zeroY} Z`}
              fill="url(#strategy-report-equity-fill)"
              opacity={0.62}
            />
          ) : null}

          {layers.pnlBars
            ? alignedPnlBars.map((value, index) => {
              const x = xAt(index) - barWidth / 2
              const y = value >= 0 ? pnlYAt(value) : pnlBaselineY
              const rectHeight = Math.max(2, Math.abs(pnlYAt(value) - pnlBaselineY))
              return (
                <rect
                  key={`pnl-bar-${index}`}
                  x={x}
                  y={y}
                  width={barWidth}
                  height={rectHeight}
                  rx={1.5}
                  fill={value >= 0 ? 'hsl(var(--tv-green) / 0.42)' : 'hsl(var(--tv-red) / 0.42)'}
                />
              )
            })
            : null}

          {layers.drawdown && alignedDrawdown.length > 1 ? (
            <path
              d={`${drawdownPathOf(alignedDrawdown)} L ${xAt(alignedDrawdown.length - 1)} ${riskTop} L ${xAt(0)} ${riskTop} Z`}
              fill="url(#strategy-report-dd-fill)"
              opacity={0.92}
            />
          ) : null}

          {layers.buyHold && alignedBuyHold.length > 0 ? (
            <path d={benchmarkPathOf(alignedBuyHold)} fill="none" stroke="hsl(var(--tv-amber) / 0.92)" strokeWidth={2.1} strokeDasharray="7 5" />
          ) : null}
          {layers.equity && alignedEquity.length > 0 ? (
            <path d={pathOf(alignedEquity)} fill="none" stroke="hsl(var(--tv-green))" strokeWidth={2.8} />
          ) : null}
          {layers.drawdown && alignedDrawdown.length > 0 ? (
            <path d={drawdownPathOf(alignedDrawdown)} fill="none" stroke="hsl(var(--tv-red) / 0.86)" strokeWidth={1.8} />
          ) : null}
        </g>

        <line x1={left} x2={width - right} y1={riskTop} y2={riskTop} stroke="hsl(var(--border) / 0.34)" />
        <line x1={left} x2={width - right} y1={pnlBaselineY} y2={pnlBaselineY} stroke="hsl(var(--foreground) / 0.14)" strokeDasharray="4 4" />
        <text x={left + 4} y={riskTop + 14} fill="hsl(var(--muted-foreground))" fontSize="11" fontWeight="600">
          Risk & executions
        </text>
        {layers.drawdown && alignedDrawdown.length > 0 ? (
          <text x={width - right + 10} y={drawdownYAt(drawdownMin) - 2} fill="hsl(var(--tv-red))" fontSize="10" fontWeight="600">
            {formatSignedPercent(drawdownMin, 1)}
          </text>
        ) : null}

        {xTicks.map((tick, index) => (
          <text key={`${tick.label}-${index}`} x={tick.x} y={height - 10} textAnchor="middle" fill="hsl(var(--muted-foreground))" fontSize="11">
            {tick.label}
          </text>
        ))}

        {endLabels.map((label) => (
          <g key={label.key}>
            <rect
              x={width - right + 6}
              y={label.y - 9}
              width={62}
              height={18}
              rx={5}
              fill={label.color}
              opacity={0.94}
            />
            <text x={width - right + 37} y={label.y + 4} textAnchor="middle" fill="white" fontSize="10" fontWeight="600">
              {formatSignedPercent(label.value, 1)}
            </text>
          </g>
        ))}

        {!hasMainSeries ? (
          <text x={left + innerWidth / 2} y={top + innerHeight / 2} textAnchor="middle" fill="hsl(var(--muted-foreground))" fontSize="13">
            No performance series available
          </text>
        ) : null}

        <g transform={`translate(${left}, ${height - 24})`}>
          {layers.equity && typeof lastEquity === 'number' ? (
            <LegendItem color="hsl(var(--tv-green))" label="Equity" value={formatSignedPercent(lastEquity, 2)} x={0} />
          ) : null}
          {layers.buyHold && typeof lastBuyHold === 'number' ? (
            <LegendItem color="hsl(var(--tv-amber))" label="Buy & hold" value={formatSignedPercent(lastBuyHold, 2)} x={150} dashed />
          ) : null}
          {showRiskStrip && typeof lastDrawdown === 'number' ? (
            <LegendItem color="hsl(var(--tv-red))" label="Drawdown" value={formatSignedPercent(lastDrawdown, 2)} x={334} />
          ) : null}
        </g>
      </svg>
    </div>
  )
}

function LegendItem({
  color,
  dashed = false,
  label,
  value,
  x,
}: {
  color: string
  dashed?: boolean
  label: string
  value: string
  x: number
}) {
  return (
    <g transform={`translate(${x}, 0)`}>
      <line x1={0} x2={24} y1={0} y2={0} stroke={color} strokeWidth={3} strokeDasharray={dashed ? '6 4' : undefined} strokeLinecap="round" />
      <text x={32} y={4} fill="hsl(var(--muted-foreground))" fontSize="11" fontWeight="600">
        {label}
      </text>
      <text x={104} y={4} fill={color} fontSize="11" fontWeight="700">
        {value}
      </text>
    </g>
  )
}
