import { useId, useMemo } from 'react'
import { useI18n } from '../../i18n'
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
  const { t } = useI18n()
  const clipPathId = useId()
  const chartId = useId().replace(/:/g, '')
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
  const chartBgId = `${chartId}-chart-bg`
  const riskShelfId = `${chartId}-risk-shelf`
  const drawdownFillId = `${chartId}-dd-fill`
  const equityFillId = `${chartId}-equity-fill`
  const buyHoldStrokeId = `${chartId}-buyhold-stroke`
  const pnlProfitId = `${chartId}-pnl-profit`
  const pnlLossId = `${chartId}-pnl-loss`
  const glowId = `${chartId}-soft-glow`
  return (
    <div ref={containerRef} className="w-full">
      <svg viewBox={`0 0 ${width} ${height}`} className="h-[326px] w-full rounded-lg bg-[hsl(var(--background)/0.82)]">
        <defs>
          <radialGradient id={chartBgId} cx="32%" cy="0%" r="95%">
            <stop offset="0%" stopColor="hsl(var(--tv-blue) / 0.055)" />
            <stop offset="48%" stopColor="hsl(var(--surface-soft) / 0.10)" />
            <stop offset="100%" stopColor="hsl(var(--background) / 0.08)" />
          </radialGradient>
          <linearGradient id={riskShelfId} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="hsl(var(--tv-red) / 0.025)" />
            <stop offset="62%" stopColor="hsl(var(--surface-soft) / 0.08)" />
            <stop offset="100%" stopColor="hsl(var(--tv-red) / 0.10)" />
          </linearGradient>
          <linearGradient id={drawdownFillId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="hsl(var(--tv-red) / 0.02)" />
            <stop offset="100%" stopColor="hsl(var(--tv-red) / 0.18)" />
          </linearGradient>
          <linearGradient id={equityFillId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="hsl(var(--tv-green) / 0.10)" />
            <stop offset="48%" stopColor="hsl(var(--tv-blue) / 0.035)" />
            <stop offset="100%" stopColor="hsl(var(--tv-green) / 0)" />
          </linearGradient>
          <linearGradient id={buyHoldStrokeId} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="hsl(var(--tv-amber) / 0.70)" />
            <stop offset="100%" stopColor="hsl(var(--tv-amber))" />
          </linearGradient>
          <linearGradient id={pnlProfitId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="hsl(var(--tv-green) / 0.55)" />
            <stop offset="100%" stopColor="hsl(var(--tv-green) / 0.18)" />
          </linearGradient>
          <linearGradient id={pnlLossId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="hsl(var(--tv-red) / 0.18)" />
            <stop offset="100%" stopColor="hsl(var(--tv-red) / 0.58)" />
          </linearGradient>
          <filter id={glowId} x="-8%" y="-22%" width="116%" height="144%">
            <feGaussianBlur stdDeviation="1.6" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
          <clipPath id={clipPathId}>
            <rect x={left} y={top} width={innerWidth} height={innerHeight} rx="8" />
          </clipPath>
        </defs>

        <rect x={left} y={top} width={innerWidth} height={innerHeight} rx="8" fill={`url(#${chartBgId})`} />
        <rect x={left} y={riskTop - 6} width={innerWidth} height={riskHeight + 8} rx="8" fill={`url(#${riskShelfId})`} />

        {yTicks.map((tick) => (
          <g key={tick.value}>
            <line x1={left} x2={width - right} y1={tick.y} y2={tick.y} stroke="hsl(var(--border) / 0.26)" />
            <text
              x={width - 8}
              y={tick.y + 4}
              textAnchor="end"
              fill="hsl(var(--muted-foreground))"
              fontSize="10"
            >
              {formatSignedPercent(tick.value, mainTickPrecision)}
            </text>
          </g>
        ))}

        {xTicks.map((tick, index) => (
          <line key={`grid-${tick.label}-${index}`} x1={tick.x} x2={tick.x} y1={top} y2={top + innerHeight} stroke="hsl(var(--border) / 0.16)" />
        ))}

        <line x1={width - 1} x2={width - 1} y1={top} y2={top + innerHeight} stroke="hsl(var(--border) / 0.42)" />
        <line x1={left} x2={width - right} y1={zeroY} y2={zeroY} stroke="hsl(var(--foreground) / 0.24)" strokeDasharray="5 5" />
        <text x={left + 4} y={top + 14} fill="hsl(var(--muted-foreground))" fontSize="10" fontWeight="600">
          {t('report.chart.performancePercent')}
        </text>

        <g clipPath={`url(#${clipPathId})`}>
          {alignedEquity.length > 1 ? (
            <path
              d={`${pathOf(alignedEquity)} L ${xAt(alignedEquity.length - 1)} ${zeroY} L ${xAt(0)} ${zeroY} Z`}
              fill={`url(#${equityFillId})`}
              opacity={0.82}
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
                  fill={value >= 0 ? `url(#${pnlProfitId})` : `url(#${pnlLossId})`}
                />
              )
            })
            : null}

          {alignedDrawdown.length > 1 ? (
            <path
              d={`${drawdownPathOf(alignedDrawdown)} L ${xAt(alignedDrawdown.length - 1)} ${riskTop} L ${xAt(0)} ${riskTop} Z`}
              fill={`url(#${drawdownFillId})`}
              opacity={0.92}
            />
          ) : null}

          {alignedBuyHold.length > 0 ? (
            <path d={benchmarkPathOf(alignedBuyHold)} fill="none" stroke={`url(#${buyHoldStrokeId})`} strokeWidth={2.25} strokeDasharray="7 5" strokeLinecap="round" />
          ) : null}
          {alignedEquity.length > 0 ? (
            <>
              <path d={pathOf(alignedEquity)} fill="none" stroke="hsl(var(--tv-green) / 0.16)" strokeWidth={4.5} filter={`url(#${glowId})`} />
              <path d={pathOf(alignedEquity)} fill="none" stroke="hsl(var(--tv-green) / 0.92)" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" />
            </>
          ) : null}
          {alignedDrawdown.length > 0 ? (
            <path d={drawdownPathOf(alignedDrawdown)} fill="none" stroke="hsl(var(--tv-red) / 0.82)" strokeWidth={1.6} strokeLinecap="round" />
          ) : null}
        </g>

        <line x1={left} x2={width - right} y1={riskTop} y2={riskTop} stroke="hsl(var(--border) / 0.26)" />
        <line x1={left} x2={width - right} y1={pnlBaselineY} y2={pnlBaselineY} stroke="hsl(var(--foreground) / 0.14)" strokeDasharray="4 4" />
        <rect x={left + 5} y={riskTop + 4} width={68} height={16} rx={5} fill="hsl(var(--background) / 0.58)" stroke="hsl(var(--border) / 0.3)" />
        <text x={left + 11} y={riskTop + 16} fill="hsl(var(--muted-foreground) / 0.86)" fontSize="9" fontWeight="600">
          {t('report.chart.riskOverlay')}
        </text>
        {alignedDrawdown.length > 0 ? (
          <text
            x={width - 8}
            y={drawdownYAt(drawdownMin) - 2}
            textAnchor="end"
            fill="hsl(var(--tv-red))"
            fontSize="9"
            fontWeight="600"
          >
            {formatSignedPercent(drawdownMin, 1)}
          </text>
        ) : null}

        {xTicks.map((tick, index) => (
          <text key={`${tick.label}-${index}`} x={tick.x} y={height - 7} textAnchor="middle" fill="hsl(var(--muted-foreground))" fontSize="10">
            {tick.label}
          </text>
        ))}

        {endLabels.map((label) => (
          <g key={label.key}>
            <rect
              x={width - 52}
              y={label.y - 9}
              width={48}
              height={17}
              rx={5}
              fill={label.color}
              opacity={0.94}
            />
            <text x={width - 28} y={label.y + 3} textAnchor="middle" fill="white" fontSize="9" fontWeight="600">
              {formatSignedPercent(label.value, 1)}
            </text>
          </g>
        ))}

        {!hasMainSeries ? (
          <text x={left + innerWidth / 2} y={top + innerHeight / 2} textAnchor="middle" fill="hsl(var(--muted-foreground))" fontSize="13">
            {t('report.chart.noPerformanceSeries')}
          </text>
        ) : null}

        <g transform={`translate(${left}, ${height - 20})`}>
          {typeof lastEquity === 'number' ? (
            <LegendItem color="hsl(var(--tv-green))" label={t('report.chart.equity')} value={formatSignedPercent(lastEquity, 2)} x={0} />
          ) : null}
          {typeof lastBuyHold === 'number' ? (
            <LegendItem color="hsl(var(--tv-amber))" label={t('report.chart.buyHold')} value={formatSignedPercent(lastBuyHold, 2)} x={150} dashed />
          ) : null}
          {showRiskStrip && typeof lastDrawdown === 'number' ? (
            <LegendItem color="hsl(var(--tv-red))" label={t('report.chart.drawdown')} value={formatSignedPercent(lastDrawdown, 2)} x={334} />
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
