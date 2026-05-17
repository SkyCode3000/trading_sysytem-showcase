import { useId, useMemo } from 'react'
import { useResponsiveSvgWidth } from './chartSvg'
import {
  buildOverviewChartModel,
} from './overviewChartModel'
import { formatSignedPercent } from './reportShared'

export {
  BenchmarkingCard,
  DistributionChart,
  ProfitStructureChart,
  WinLossDonut,
} from './StrategyReportMetricCharts'

export function OverviewChart({
  times,
  equityPercent,
  buyHoldPercent,
  drawdownPercent,
  pnlDeltaPercent,
}: {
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
        times,
        equityPercent,
        buyHoldPercent,
        drawdownPercent,
        pnlDeltaPercent,
        width,
      }),
    [buyHoldPercent, drawdownPercent, equityPercent, pnlDeltaPercent, times, width]
  )
  const hasMainSeries = alignedEquity.length > 1 || alignedBuyHold.length > 1
  const showRiskStrip = alignedDrawdown.length > 1 || alignedPnlBars.length > 1
  const lastEquity = alignedEquity.at(-1)
  const lastBuyHold = alignedBuyHold.at(-1)
  const lastDrawdown = alignedDrawdown.at(-1)
  return (
    <div ref={containerRef} className="w-full">
      <svg viewBox={`0 0 ${width} ${height}`} className="h-[342px] w-full rounded-lg bg-[hsl(var(--background)/0.82)]">
        <defs>
          <linearGradient id="strategy-report-chart-bg" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="hsl(var(--tv-blue) / 0.1)" />
            <stop offset="46%" stopColor="hsl(var(--surface-soft) / 0.18)" />
            <stop offset="100%" stopColor="hsl(var(--background) / 0.05)" />
          </linearGradient>
          <linearGradient id="strategy-report-risk-shelf" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="hsl(var(--background) / 0)" />
            <stop offset="100%" stopColor="hsl(var(--tv-red) / 0.11)" />
          </linearGradient>
          <linearGradient id="strategy-report-dd-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="hsl(var(--tv-red) / 0.03)" />
            <stop offset="100%" stopColor="hsl(var(--tv-red) / 0.22)" />
          </linearGradient>
          <linearGradient id="strategy-report-equity-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="hsl(var(--tv-green) / 0.24)" />
            <stop offset="56%" stopColor="hsl(var(--tv-blue) / 0.06)" />
            <stop offset="100%" stopColor="hsl(var(--tv-green) / 0)" />
          </linearGradient>
          <filter id="strategy-report-soft-glow" x="-6%" y="-20%" width="112%" height="140%">
            <feGaussianBlur stdDeviation="2.4" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
          <clipPath id={clipPathId}>
            <rect x={left} y={top} width={innerWidth} height={innerHeight} rx="8" />
          </clipPath>
        </defs>

        <rect x={left} y={top} width={innerWidth} height={innerHeight} rx="8" fill="url(#strategy-report-chart-bg)" />
        <rect x={left} y={riskTop - 6} width={innerWidth} height={riskHeight + 8} rx="8" fill="url(#strategy-report-risk-shelf)" />

        {yTicks.map((tick) => (
          <g key={tick.value}>
            <line x1={left} x2={width - right} y1={tick.y} y2={tick.y} stroke="hsl(var(--border) / 0.34)" />
            <text x={width - right + 10} y={tick.y + 4} fill="hsl(var(--muted-foreground))" fontSize="11">
              {formatSignedPercent(tick.value, mainTickPrecision)}
            </text>
          </g>
        ))}

        {xTicks.map((tick, index) => (
          <line key={`grid-${tick.label}-${index}`} x1={tick.x} x2={tick.x} y1={top} y2={top + innerHeight} stroke="hsl(var(--border) / 0.2)" />
        ))}

        <line x1={width - right} x2={width - right} y1={top} y2={top + innerHeight} stroke="hsl(var(--border) / 0.52)" />
        <line x1={left} x2={width - right} y1={zeroY} y2={zeroY} stroke="hsl(var(--foreground) / 0.24)" strokeDasharray="5 5" />
        <text x={left + 4} y={top + 16} fill="hsl(var(--muted-foreground))" fontSize="11" fontWeight="600">
          Performance, %
        </text>

        <g clipPath={`url(#${clipPathId})`}>
          {alignedEquity.length > 1 ? (
            <path
              d={`${pathOf(alignedEquity)} L ${xAt(alignedEquity.length - 1)} ${zeroY} L ${xAt(0)} ${zeroY} Z`}
              fill="url(#strategy-report-equity-fill)"
              opacity={0.62}
            />
          ) : null}

          {alignedPnlBars.length > 0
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

          {alignedDrawdown.length > 1 ? (
            <path
              d={`${drawdownPathOf(alignedDrawdown)} L ${xAt(alignedDrawdown.length - 1)} ${riskTop} L ${xAt(0)} ${riskTop} Z`}
              fill="url(#strategy-report-dd-fill)"
              opacity={0.92}
            />
          ) : null}

          {alignedBuyHold.length > 0 ? (
            <path d={benchmarkPathOf(alignedBuyHold)} fill="none" stroke="hsl(var(--tv-amber) / 0.92)" strokeWidth={2.1} strokeDasharray="7 5" />
          ) : null}
          {alignedEquity.length > 0 ? (
            <>
              <path d={pathOf(alignedEquity)} fill="none" stroke="hsl(var(--tv-green) / 0.18)" strokeWidth={7} filter="url(#strategy-report-soft-glow)" />
              <path d={pathOf(alignedEquity)} fill="none" stroke="hsl(var(--tv-green))" strokeWidth={2.8} strokeLinecap="round" strokeLinejoin="round" />
            </>
          ) : null}
          {alignedDrawdown.length > 0 ? (
            <path d={drawdownPathOf(alignedDrawdown)} fill="none" stroke="hsl(var(--tv-red) / 0.86)" strokeWidth={1.8} />
          ) : null}
        </g>

        <line x1={left} x2={width - right} y1={riskTop} y2={riskTop} stroke="hsl(var(--border) / 0.26)" />
        <line x1={left} x2={width - right} y1={pnlBaselineY} y2={pnlBaselineY} stroke="hsl(var(--foreground) / 0.14)" strokeDasharray="4 4" />
        <rect x={left + 5} y={riskTop + 5} width={78} height={18} rx={6} fill="hsl(var(--background) / 0.52)" stroke="hsl(var(--border) / 0.3)" />
        <text x={left + 13} y={riskTop + 18} fill="hsl(var(--muted-foreground) / 0.86)" fontSize="10" fontWeight="600">
          Risk overlay
        </text>
        {alignedDrawdown.length > 0 ? (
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
          {typeof lastEquity === 'number' ? (
            <LegendItem color="hsl(var(--tv-green))" label="Equity" value={formatSignedPercent(lastEquity, 2)} x={0} />
          ) : null}
          {typeof lastBuyHold === 'number' ? (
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
