import type { GridResult } from '../../lib/api'
import type { RobustnessAxisValue } from './gridOptimizerRobustnessMapModel'
import type { RobustnessCubeMetricId, RobustnessCubePoint } from './gridOptimizerRobustnessCubeTypes'

export const clamp = (value: number, min = 0, max = 100) => Math.max(min, Math.min(max, value))

export const isFiniteNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value)

const normalizeRange = (value: number, min: number, max: number) => {
  if (!Number.isFinite(value)) return 0
  if (!Number.isFinite(min) || !Number.isFinite(max) || max <= min) return 50
  return clamp(((value - min) / (max - min)) * 100)
}

const normalizeParamNumber = (value: number) => {
  if (Object.is(value, -0)) return '0'
  return Number(value.toPrecision(12)).toString()
}

export const valueKey = (value: unknown) => {
  if (isFiniteNumber(value)) return `n:${normalizeParamNumber(value)}`
  if (typeof value === 'boolean') return `b:${value ? '1' : '0'}`
  if (value == null) return 'null'
  return `s:${String(value)}`
}

const valueLabel = (value: unknown) => {
  if (isFiniteNumber(value)) return normalizeParamNumber(value)
  if (typeof value === 'boolean') return value ? 'True' : 'False'
  if (value == null) return 'n/a'
  return String(value)
}

export const buildAxisValue = (value: unknown): RobustnessAxisValue => ({
  key: valueKey(value),
  label: valueLabel(value),
  raw: value,
  numericValue: isFiniteNumber(value) ? value : null,
})

export const compareAxisValues = (lhs: RobustnessAxisValue, rhs: RobustnessAxisValue) => {
  if (lhs.numericValue != null && rhs.numericValue != null) return lhs.numericValue - rhs.numericValue
  return lhs.label.localeCompare(rhs.label, undefined, { numeric: true, sensitivity: 'base' })
}

export const average = (values: number[]) => {
  if (values.length === 0) return 0
  return values.reduce((sum, value) => sum + value, 0) / values.length
}

const scoreProfitFactor = (value: number) => clamp(((value - 0.75) / 1.25) * 100)

const scoreDrawdown = (value: number) => clamp(100 - value * 3.3)

const scoreTrades = (value: number) => clamp((value / 60) * 100)

export const layerKey = (result: GridResult) => `${result.symbol}::${result.timeframe}`

export const layerLabel = (result: GridResult) => `${result.symbol} / ${result.timeframe}`

export const scoreResult = (result: GridResult, returnMin: number, returnMax: number) =>
  clamp(
    normalizeRange(result.total_return_pct, returnMin, returnMax) * 0.34 +
      scoreProfitFactor(result.profit_factor ?? 0) * 0.24 +
      scoreDrawdown(result.max_drawdown_pct) * 0.22 +
      scoreTrades(result.num_trades) * 0.2,
  )

export const representativeResult = (results: GridResult[], returnMin: number, returnMax: number) =>
  [...results].sort((lhs, rhs) => scoreResult(rhs, returnMin, returnMax) - scoreResult(lhs, returnMin, returnMax))[0]

export const metricValueForPoint = (metric: RobustnessCubeMetricId, point: Omit<RobustnessCubePoint, 'metricValue' | 'metricScore'>) => {
  if (metric === 'volume') return point.cubeScore
  if (metric === 'return') return point.totalReturn
  if (metric === 'profit_factor') return point.profitFactor
  if (metric === 'drawdown') return point.drawdown
  if (metric === 'trades') return point.trades
  return point.cubeScore
}

export const metricScore = (metric: RobustnessCubeMetricId, value: number, min: number, max: number) => {
  if (metric === 'drawdown') return 100 - normalizeRange(value, min, max)
  if (metric === 'profit_factor') return scoreProfitFactor(value)
  if (metric === 'trades') return scoreTrades(value)
  if (metric === 'stability' || metric === 'volume') return clamp(value)
  return normalizeRange(value, min, max)
}
