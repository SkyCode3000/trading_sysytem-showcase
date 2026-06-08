import type { GridResult } from '../../lib/api'
import type { OptimizerParamColumn } from './resultsTree'

export type RobustnessMetricId = 'stability' | 'return' | 'profit_factor' | 'drawdown' | 'trades'

export interface RobustnessParamOption {
  id: string
  label: string
  distinctCount: number
  isNumeric: boolean
}

export interface RobustnessAxisValue {
  key: string
  label: string
  raw: unknown
  numericValue: number | null
}

export interface RobustnessMapCell {
  key: string
  xKey: string
  yKey: string
  xLabel: string
  yLabel: string
  count: number
  result: GridResult
  bestReturn: number
  averageReturn: number
  averageProfitFactor: number
  averageTrades: number
  minDrawdown: number
  maxSharpe: number
  baseScore: number
  neighborScore: number
  neighborCount: number
  stabilityScore: number
  metricValue: number
  metricScore: number
}

export interface RobustnessMapModel {
  xParam: RobustnessParamOption
  yParam: RobustnessParamOption
  xValues: RobustnessAxisValue[]
  yValues: RobustnessAxisValue[]
  cells: RobustnessMapCell[]
  cellByKey: Map<string, RobustnessMapCell>
  stableCell: RobustnessMapCell | null
  bestReturnCell: RobustnessMapCell | null
  overfitRisk: boolean
  insight: string
  coverageRatio: number
}

export interface RobustnessMapLensModel {
  selectedCell: RobustnessMapCell | null
  stableCell: RobustnessMapCell | null
  bestCell: RobustnessMapCell | null
  selectedOrStable: RobustnessMapCell | null
}

const clamp = (value: number, min = 0, max = 100) => Math.max(min, Math.min(max, value))

export const buildRobustnessCellKey = (xKey: string, yKey: string) => JSON.stringify([xKey, yKey])

const readRobustnessCellKey = (key: string) => {
  const parsed = JSON.parse(key) as [string, string]
  return { xKey: parsed[0], yKey: parsed[1] }
}

const isFiniteNumber = (value: unknown): value is number =>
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

const valueKey = (value: unknown) => {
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

const buildAxisValue = (value: unknown): RobustnessAxisValue => ({
  key: valueKey(value),
  label: valueLabel(value),
  raw: value,
  numericValue: isFiniteNumber(value) ? value : null,
})

const compareAxisValues = (lhs: RobustnessAxisValue, rhs: RobustnessAxisValue) => {
  if (lhs.numericValue != null && rhs.numericValue != null) return lhs.numericValue - rhs.numericValue
  return lhs.label.localeCompare(rhs.label, undefined, { numeric: true, sensitivity: 'base' })
}

export const getRobustnessMetricLabel = (metric: RobustnessMetricId) => {
  if (metric === 'return') return 'Return %'
  if (metric === 'profit_factor') return 'Profit Factor'
  if (metric === 'drawdown') return 'Drawdown'
  if (metric === 'trades') return 'Trades'
  return 'Stability'
}

export const formatRobustnessMetricValue = (metric: RobustnessMetricId, value: number) => {
  if (!Number.isFinite(value)) return '--'
  if (metric === 'return') return `${value.toFixed(1)}%`
  if (metric === 'profit_factor') return value.toFixed(2)
  if (metric === 'drawdown') return `${value.toFixed(1)}%`
  if (metric === 'trades') return String(Math.round(value))
  return `${Math.round(value)}`
}

export const buildRobustnessParamOptions = (
  results: GridResult[],
  paramColumns: OptimizerParamColumn[],
): RobustnessParamOption[] => {
  return paramColumns
    .map((column) => {
      const values = new Map<string, unknown>()
      let hasValue = false
      let hasNonNumericValue = false
      for (const result of results) {
        const value = result.inputs?.[column.id]
        if (value == null) continue
        hasValue = true
        values.set(valueKey(value), value)
        if (!isFiniteNumber(value)) hasNonNumericValue = true
      }

      return {
        id: column.id,
        label: column.label,
        distinctCount: values.size,
        isNumeric: hasValue && !hasNonNumericValue,
      }
    })
    .filter((option) => option.distinctCount >= 2)
    .sort((lhs, rhs) => {
      if (lhs.isNumeric !== rhs.isNumeric) return lhs.isNumeric ? -1 : 1
      return rhs.distinctCount - lhs.distinctCount || lhs.label.localeCompare(rhs.label)
    })
}

export const selectRobustnessMapCellKey = (
  model: RobustnessMapModel,
  currentKey: string | null,
) => (
  currentKey && model.cellByKey.has(currentKey)
    ? currentKey
    : model.stableCell?.key ?? model.cells[0]?.key ?? null
)

export const buildRobustnessMapLensModel = (
  model: RobustnessMapModel,
  selectedKey: string | null,
): RobustnessMapLensModel => {
  const selectedCell = selectedKey ? model.cellByKey.get(selectedKey) ?? null : null
  const stableCell = model.stableCell
  const bestCell = model.bestReturnCell
  return {
    bestCell,
    selectedCell,
    selectedOrStable: selectedCell ?? stableCell ?? bestCell,
    stableCell,
  }
}

const average = (values: number[]) => {
  if (values.length === 0) return 0
  return values.reduce((sum, value) => sum + value, 0) / values.length
}

const scoreProfitFactor = (value: number) => clamp(((value - 0.75) / 1.25) * 100)

const scoreDrawdown = (value: number) => clamp(100 - value * 3.3)

const scoreTrades = (value: number) => clamp((value / 60) * 100)

const scoreBaseQuality = (
  cellResults: GridResult[],
  returnMin: number,
  returnMax: number,
) => {
  const bestReturn = Math.max(...cellResults.map((result) => result.total_return_pct))
  const avgProfitFactor = average(cellResults.map((result) => result.profit_factor ?? 0))
  const minDrawdown = Math.min(...cellResults.map((result) => result.max_drawdown_pct))
  const avgTrades = average(cellResults.map((result) => result.num_trades))

  return clamp(
    normalizeRange(bestReturn, returnMin, returnMax) * 0.36 +
      scoreProfitFactor(avgProfitFactor) * 0.26 +
      scoreDrawdown(minDrawdown) * 0.22 +
      scoreTrades(avgTrades) * 0.16,
  )
}

const chooseRepresentative = (cellResults: GridResult[]) =>
  [...cellResults].sort((lhs, rhs) => {
    const lhsScore = lhs.total_return_pct * 1.4 + (lhs.profit_factor ?? 0) * 12 - lhs.max_drawdown_pct * 0.7
    const rhsScore = rhs.total_return_pct * 1.4 + (rhs.profit_factor ?? 0) * 12 - rhs.max_drawdown_pct * 0.7
    return rhsScore - lhsScore
  })[0]

const getMetricValue = (metric: RobustnessMetricId, cell: Omit<RobustnessMapCell, 'metricValue' | 'metricScore'>) => {
  if (metric === 'return') return cell.bestReturn
  if (metric === 'profit_factor') return cell.averageProfitFactor
  if (metric === 'drawdown') return cell.minDrawdown
  if (metric === 'trades') return cell.averageTrades
  return cell.stabilityScore
}

const getMetricScore = (
  metric: RobustnessMetricId,
  value: number,
  min: number,
  max: number,
) => {
  if (metric === 'drawdown') return 100 - normalizeRange(value, min, max)
  if (metric === 'profit_factor') return scoreProfitFactor(value)
  if (metric === 'trades') return scoreTrades(value)
  if (metric === 'stability') return clamp(value)
  return normalizeRange(value, min, max)
}

export const buildRobustnessMapModel = ({
  results,
  paramColumns,
  xParamId,
  yParamId,
  metric,
}: {
  results: GridResult[]
  paramColumns: OptimizerParamColumn[]
  xParamId?: string | null
  yParamId?: string | null
  metric: RobustnessMetricId
}): RobustnessMapModel | null => {
  const paramOptions = buildRobustnessParamOptions(results, paramColumns)
  if (paramOptions.length < 2) return null

  const xParam = paramOptions.find((option) => option.id === xParamId) ?? paramOptions[0]
  const yParam =
    paramOptions.find((option) => option.id === yParamId && option.id !== xParam.id) ??
    paramOptions.find((option) => option.id !== xParam.id)
  if (!yParam) return null

  const xValuesByKey = new Map<string, RobustnessAxisValue>()
  const yValuesByKey = new Map<string, RobustnessAxisValue>()
  const grouped = new Map<string, GridResult[]>()

  for (const result of results) {
    const xValue = result.inputs?.[xParam.id]
    const yValue = result.inputs?.[yParam.id]
    if (xValue == null || yValue == null) continue
    const xAxisValue = buildAxisValue(xValue)
    const yAxisValue = buildAxisValue(yValue)
    xValuesByKey.set(xAxisValue.key, xAxisValue)
    yValuesByKey.set(yAxisValue.key, yAxisValue)
    const key = buildRobustnessCellKey(xAxisValue.key, yAxisValue.key)
    const bucket = grouped.get(key)
    if (bucket) bucket.push(result)
    else grouped.set(key, [result])
  }

  const xValues = Array.from(xValuesByKey.values()).sort(compareAxisValues)
  const yValues = Array.from(yValuesByKey.values()).sort(compareAxisValues)
  if (xValues.length < 2 || yValues.length < 2) return null

  const returnValues = results.map((result) => result.total_return_pct)
  const returnMin = Math.min(...returnValues)
  const returnMax = Math.max(...returnValues)
  const xIndexByKey = new Map(xValues.map((value, index) => [value.key, index]))
  const yIndexByKey = new Map(yValues.map((value, index) => [value.key, index]))

  const provisionalCells: Array<Omit<RobustnessMapCell, 'neighborScore' | 'neighborCount' | 'stabilityScore' | 'metricValue' | 'metricScore'>> = []
  for (const [key, cellResults] of grouped.entries()) {
    const { xKey, yKey } = readRobustnessCellKey(key)
    const xValue = xValuesByKey.get(xKey)
    const yValue = yValuesByKey.get(yKey)
    if (!xValue || !yValue) continue

    const representative = chooseRepresentative(cellResults)
    provisionalCells.push({
      key,
      xKey,
      yKey,
      xLabel: xValue.label,
      yLabel: yValue.label,
      count: cellResults.length,
      result: representative,
      bestReturn: Math.max(...cellResults.map((result) => result.total_return_pct)),
      averageReturn: average(cellResults.map((result) => result.total_return_pct)),
      averageProfitFactor: average(cellResults.map((result) => result.profit_factor ?? 0)),
      averageTrades: average(cellResults.map((result) => result.num_trades)),
      minDrawdown: Math.min(...cellResults.map((result) => result.max_drawdown_pct)),
      maxSharpe: Math.max(...cellResults.map((result) => result.sharpe_ratio)),
      baseScore: scoreBaseQuality(cellResults, returnMin, returnMax),
    })
  }

  const provisionalByKey = new Map(provisionalCells.map((cell) => [cell.key, cell]))
  const cellsWithStability = provisionalCells.map((cell) => {
    const xIndex = xIndexByKey.get(cell.xKey) ?? -1
    const yIndex = yIndexByKey.get(cell.yKey) ?? -1
    const neighbors: typeof provisionalCells = []
    for (let dx = -1; dx <= 1; dx += 1) {
      for (let dy = -1; dy <= 1; dy += 1) {
        if (dx === 0 && dy === 0) continue
        const xNeighbor = xValues[xIndex + dx]
        const yNeighbor = yValues[yIndex + dy]
        if (!xNeighbor || !yNeighbor) continue
        const neighbor = provisionalByKey.get(buildRobustnessCellKey(xNeighbor.key, yNeighbor.key))
        if (neighbor) neighbors.push(neighbor)
      }
    }

    const neighborScore = neighbors.length > 0 ? average(neighbors.map((neighbor) => neighbor.baseScore)) : 0
    const supportScore = clamp((neighbors.length / 4) * 100)
    const countScore = clamp(cell.count * 28)
    const stabilityScore = clamp(
      cell.baseScore * 0.44 +
        neighborScore * 0.34 +
        supportScore * 0.14 +
        countScore * 0.08,
    )

    return {
      ...cell,
      neighborScore,
      neighborCount: neighbors.length,
      stabilityScore,
    }
  })

  const metricValues = cellsWithStability.map((cell) => getMetricValue(metric, cell))
  const metricMin = Math.min(...metricValues)
  const metricMax = Math.max(...metricValues)
  const cells = cellsWithStability.map<RobustnessMapCell>((cell) => {
    const metricValue = getMetricValue(metric, cell)
    return {
      ...cell,
      metricValue,
      metricScore: getMetricScore(metric, metricValue, metricMin, metricMax),
    }
  })

  const stableCell = [...cells].sort((lhs, rhs) => rhs.stabilityScore - lhs.stabilityScore)[0] ?? null
  const bestReturnCell = [...cells].sort((lhs, rhs) => rhs.bestReturn - lhs.bestReturn)[0] ?? null
  const overfitRisk = Boolean(
    stableCell &&
      bestReturnCell &&
      bestReturnCell.key !== stableCell.key &&
      (bestReturnCell.neighborCount <= 1 || bestReturnCell.stabilityScore + 12 < stableCell.stabilityScore),
  )

  const insight = overfitRisk
    ? 'Best return is an isolated spike. Prefer the stable zone before trusting the top row.'
    : stableCell && bestReturnCell && stableCell.key === bestReturnCell.key
      ? 'Best return sits inside the strongest stability zone.'
      : 'Use the stable zone as the safer candidate, then validate on adjacent markets.'

  return {
    xParam,
    yParam,
    xValues,
    yValues,
    cells,
    cellByKey: new Map(cells.map((cell) => [cell.key, cell])),
    stableCell,
    bestReturnCell,
    overfitRisk,
    insight,
    coverageRatio: cells.length / Math.max(1, xValues.length * yValues.length),
  }
}
