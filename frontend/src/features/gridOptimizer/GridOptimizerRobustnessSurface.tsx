import { useI18n, type TranslationKey } from '../../i18n'
import {
  formatRobustnessMetricValue,
  type RobustnessMapCell,
  type RobustnessMapModel,
  type RobustnessMetricId,
} from './gridOptimizerRobustnessMapModel'

interface GridOptimizerRobustnessSurfaceProps {
  model: RobustnessMapModel
  metric: RobustnessMetricId
  selectedKey: string | null
  onSelectCell: (key: string) => void
}

type Point = { x: number; y: number }

const TILE_WIDTH = 58
const TILE_HEIGHT = 32
const MAX_ELEVATION = 86
const MARGIN = 28

const ROBUSTNESS_METRIC_LABEL_KEYS: Record<RobustnessMetricId, TranslationKey> = {
  stability: 'scan.robustness.metric.stability',
  return: 'scan.robustness.metric.return',
  profit_factor: 'scan.robustness.metric.profitFactor',
  drawdown: 'scan.robustness.metric.drawdown',
  trades: 'scan.robustness.metric.trades',
}

const polygonPoints = (points: Point[]) =>
  points.map((point) => `${point.x.toFixed(1)},${point.y.toFixed(1)}`).join(' ')

const clampScore = (value: number) => Math.max(0, Math.min(100, value))

const toneForScore = (score: number) => {
  if (score >= 72) return 'green'
  if (score >= 48) return 'amber'
  return 'red'
}

const toneColor = (score: number, alpha: number) => {
  const tone = toneForScore(score)
  if (tone === 'green') return `hsl(var(--tv-green) / ${alpha})`
  if (tone === 'amber') return `hsl(var(--tv-amber) / ${alpha})`
  return `hsl(var(--tv-red) / ${alpha})`
}

const axisLabelEvery = (count: number) => {
  if (count <= 6) return 1
  if (count <= 12) return 2
  return Math.ceil(count / 6)
}

export default function GridOptimizerRobustnessSurface({
  model,
  metric,
  selectedKey,
  onSelectCell,
}: GridOptimizerRobustnessSurfaceProps) {
  const { t } = useI18n()
  const cols = model.xValues.length
  const rows = model.yValues.length
  const viewWidth = Math.max(420, ((cols + rows) * TILE_WIDTH) / 2 + MARGIN * 3)
  const viewHeight = Math.max(300, ((cols + rows) * TILE_HEIGHT) / 2 + MAX_ELEVATION + MARGIN * 3)
  const originX = viewWidth / 2 - ((cols - rows) * TILE_WIDTH) / 4
  const originY = MARGIN + MAX_ELEVATION
  const xLabelEvery = axisLabelEvery(cols)
  const yLabelEvery = axisLabelEvery(rows)

  const project = (xIndex: number, yIndex: number, score: number): Point => ({
    x: originX + ((xIndex - yIndex) * TILE_WIDTH) / 2,
    y: originY + ((xIndex + yIndex) * TILE_HEIGHT) / 2 - (clampScore(score) / 100) * MAX_ELEVATION,
  })

  const tilePoints = (xIndex: number, yIndex: number, score: number) => {
    const top = project(xIndex, yIndex, score)
    const base = project(xIndex, yIndex, 0)
    return {
      top,
      base,
      topDiamond: [
        { x: top.x, y: top.y - TILE_HEIGHT / 2 },
        { x: top.x + TILE_WIDTH / 2, y: top.y },
        { x: top.x, y: top.y + TILE_HEIGHT / 2 },
        { x: top.x - TILE_WIDTH / 2, y: top.y },
      ],
      baseDiamond: [
        { x: base.x, y: base.y - TILE_HEIGHT / 2 },
        { x: base.x + TILE_WIDTH / 2, y: base.y },
        { x: base.x, y: base.y + TILE_HEIGHT / 2 },
        { x: base.x - TILE_WIDTH / 2, y: base.y },
      ],
    }
  }

  const cells = model.cells
    .map((cell) => ({
      cell,
      xIndex: model.xValues.findIndex((value) => value.key === cell.xKey),
      yIndex: model.yValues.findIndex((value) => value.key === cell.yKey),
    }))
    .filter((item) => item.xIndex >= 0 && item.yIndex >= 0)
    .sort((lhs, rhs) => (lhs.xIndex + lhs.yIndex) - (rhs.xIndex + rhs.yIndex))

  const renderCell = (cell: RobustnessMapCell, xIndex: number, yIndex: number) => {
    const selected = selectedKey === cell.key
    const isStable = model.stableCell?.key === cell.key
    const isBestSpike = model.bestReturnCell?.key === cell.key && !isStable
    const points = tilePoints(xIndex, yIndex, cell.metricScore)
    const topFill = toneColor(cell.metricScore, selected ? 0.46 : 0.34)
    const leftFill = toneColor(cell.metricScore, 0.18)
    const rightFill = toneColor(cell.metricScore, 0.25)
    const stroke = selected
      ? 'hsl(var(--primary) / 0.82)'
      : isStable
        ? 'hsl(var(--tv-green) / 0.72)'
        : isBestSpike
          ? 'hsl(var(--tv-amber) / 0.68)'
          : 'hsl(var(--border) / 0.52)'

    return (
      <g
        key={cell.key}
        className="cursor-pointer outline-none transition-opacity hover:opacity-95"
        role="button"
        tabIndex={0}
        onClick={() => onSelectCell(cell.key)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') onSelectCell(cell.key)
        }}
        aria-label={`${model.xParam.label} ${cell.xLabel}, ${model.yParam.label} ${cell.yLabel}, ${formatRobustnessMetricValue(metric, cell.metricValue)}`}
      >
        <title>
          {`${model.xParam.label}: ${cell.xLabel} | ${model.yParam.label}: ${cell.yLabel} | ${formatRobustnessMetricValue(metric, cell.metricValue)}`}
        </title>
        <polygon
          points={polygonPoints([points.topDiamond[2], points.topDiamond[3], points.baseDiamond[3], points.baseDiamond[2]])}
          fill={leftFill}
          stroke="hsl(var(--border) / 0.32)"
          strokeWidth="0.8"
        />
        <polygon
          points={polygonPoints([points.topDiamond[1], points.topDiamond[2], points.baseDiamond[2], points.baseDiamond[1]])}
          fill={rightFill}
          stroke="hsl(var(--border) / 0.32)"
          strokeWidth="0.8"
        />
        <polygon
          points={polygonPoints(points.topDiamond)}
          fill={topFill}
          stroke={stroke}
          strokeWidth={selected || isStable || isBestSpike ? 1.8 : 0.9}
        />
        {(isStable || isBestSpike) && (
          <circle
            cx={points.top.x}
            cy={points.top.y - TILE_HEIGHT / 2 - 3}
            r={isStable ? 4 : 3.5}
            fill={isStable ? 'hsl(var(--tv-green))' : 'hsl(var(--tv-amber))'}
            stroke="hsl(var(--background) / 0.92)"
            strokeWidth="1.5"
          />
        )}
      </g>
    )
  }

  return (
    <div className="min-w-0 overflow-hidden rounded-[14px] border border-border/55 bg-[radial-gradient(circle_at_50%_0%,hsl(var(--primary)/0.10),transparent_48%),hsl(var(--surface)/0.16)] p-3">
      <div className="relative overflow-auto rounded-xl border border-border/35 bg-[hsl(var(--background)/0.22)]">
        <svg
          viewBox={`0 0 ${viewWidth} ${viewHeight}`}
          className="block min-h-[320px] w-full min-w-[520px]"
          role="img"
          aria-label={t('scan.robustness.surfaceAria')}
        >
          <defs>
            <linearGradient id="robustness-ground" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="hsl(var(--surface-soft) / 0.16)" />
              <stop offset="100%" stopColor="hsl(var(--surface-soft) / 0.04)" />
            </linearGradient>
          </defs>
          <rect width={viewWidth} height={viewHeight} fill="url(#robustness-ground)" />
          <g opacity="0.5">
            {model.xValues.map((xValue, index) => {
              if (index % xLabelEvery !== 0 && index !== model.xValues.length - 1) return null
              const start = project(index, 0, 0)
              const end = project(index, rows - 1, 0)
              return (
                <g key={`x-grid-${xValue.key}`}>
                  <line
                    x1={start.x}
                    y1={start.y}
                    x2={end.x}
                    y2={end.y}
                    stroke="hsl(var(--border) / 0.32)"
                    strokeWidth="0.8"
                  />
                </g>
              )
            })}
            {model.yValues.map((yValue, index) => {
              if (index % yLabelEvery !== 0 && index !== model.yValues.length - 1) return null
              const start = project(0, index, 0)
              const end = project(cols - 1, index, 0)
              return (
                <g key={`y-grid-${yValue.key}`}>
                  <line
                    x1={start.x}
                    y1={start.y}
                    x2={end.x}
                    y2={end.y}
                    stroke="hsl(var(--border) / 0.32)"
                    strokeWidth="0.8"
                  />
                </g>
              )
            })}
          </g>
          <g>{cells.map(({ cell, xIndex, yIndex }) => renderCell(cell, xIndex, yIndex))}</g>
          <g className="font-sans text-[10px] font-semibold" fill="hsl(var(--muted-foreground))">
            {model.xValues.map((xValue, index) => {
              if (index % xLabelEvery !== 0 && index !== model.xValues.length - 1) return null
              const point = project(index, rows - 1, 0)
              return (
                <text
                  key={`x-label-${xValue.key}`}
                  x={point.x + 8}
                  y={point.y + 20}
                  textAnchor="middle"
                >
                  {xValue.label}
                </text>
              )
            })}
            {model.yValues.map((yValue, index) => {
              if (index % yLabelEvery !== 0 && index !== model.yValues.length - 1) return null
              const point = project(0, index, 0)
              return (
                <text
                  key={`y-label-${yValue.key}`}
                  x={point.x - 28}
                  y={point.y + 4}
                  textAnchor="end"
                >
                  {yValue.label}
                </text>
              )
            })}
          </g>
        </svg>
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[10px] text-muted-foreground">
        <span>{t('scan.robustness.surfaceHeight', { metric: t(ROBUSTNESS_METRIC_LABEL_KEYS[metric]).toLowerCase() })}</span>
        <span>{t('scan.robustness.surfaceLegend')}</span>
      </div>
    </div>
  )
}
