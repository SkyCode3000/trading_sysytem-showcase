import type { GridResult } from '../../lib/api'
import {
  formatRobustnessMetricValue,
  getRobustnessMetricLabel,
  type RobustnessAxisValue,
  type RobustnessMetricId,
  type RobustnessParamOption,
} from './gridOptimizerRobustnessMapModel'
import type { OptimizerParamColumn } from './resultsTree'

export type RobustnessCubeMetricId = RobustnessMetricId | 'volume'

export interface RobustnessCubeLayer {
  key: string
  label: string
  symbol: string
  timeframe: string
}

export interface RobustnessCubePoint {
  key: string
  xKey: string
  yKey: string
  zKey: string
  xIndex: number
  yIndex: number
  zIndex: number
  xLabel: string
  yLabel: string
  zLabel: string
  result: GridResult
  totalReturn: number
  profitFactor: number
  drawdown: number
  trades: number
  baseScore: number
  volumeScore: number
  cubeScore: number
  metricValue: number
  metricScore: number
  supportRatio: number
  supportCount: number
  layerCount: number
}

export interface RobustnessCubeVolume {
  key: string
  xKey: string
  yKey: string
  xIndex: number
  yIndex: number
  xLabel: string
  yLabel: string
  points: RobustnessCubePoint[]
  supportCount: number
  supportRatio: number
  averageReturn: number
  averageProfitFactor: number
  averageDrawdown: number
  averageBaseScore: number
  bestBaseScore: number
  bestReturn: number
  volumeScore: number
  bestPoint: RobustnessCubePoint
  weakestPoint: RobustnessCubePoint
}

export interface RobustnessCubeCluster {
  key: string
  label: string
  volumeKeys: string[]
  volumes: RobustnessCubeVolume[]
  xMinIndex: number
  xMaxIndex: number
  yMinIndex: number
  yMaxIndex: number
  zoneCount: number
  densityRatio: number
  averageReturn: number
  averageSupportRatio: number
  averageVolumeScore: number
  clusterScore: number
  bestVolume: RobustnessCubeVolume
  weakestVolume: RobustnessCubeVolume
}

export interface RobustnessCubeModel {
  xParam: RobustnessParamOption
  yParam: RobustnessParamOption
  xValues: RobustnessAxisValue[]
  yValues: RobustnessAxisValue[]
  zLayers: RobustnessCubeLayer[]
  points: RobustnessCubePoint[]
  pointByKey: Map<string, RobustnessCubePoint>
  volumes: RobustnessCubeVolume[]
  clusters: RobustnessCubeCluster[]
  stableVolume: RobustnessCubeVolume | null
  stableCluster: RobustnessCubeCluster | null
  stablePoint: RobustnessCubePoint | null
  bestReturnPoint: RobustnessCubePoint | null
  overfitRisk: boolean
  insight: string
  coverageRatio: number
}

export interface RobustnessCubeLensModel {
  selectedPoint: RobustnessCubePoint | null
  activePoint: RobustnessCubePoint | null
  activeIsBestSpike: boolean
  activeVolume: RobustnessCubeVolume | null
  activeCluster: RobustnessCubeCluster | null
  rankedVolumes: RobustnessCubeVolume[]
  bestReturnDelta: number | null
}

const clamp = (value: number, min = 0, max = 100) => Math.max(min, Math.min(max, value))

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

const average = (values: number[]) => {
  if (values.length === 0) return 0
  return values.reduce((sum, value) => sum + value, 0) / values.length
}

const scoreProfitFactor = (value: number) => clamp(((value - 0.75) / 1.25) * 100)

const scoreDrawdown = (value: number) => clamp(100 - value * 3.3)

const scoreTrades = (value: number) => clamp((value / 60) * 100)

const layerKey = (result: GridResult) => `${result.symbol}::${result.timeframe}`

const layerLabel = (result: GridResult) => `${result.symbol} / ${result.timeframe}`

export const getRobustnessCubeMetricLabel = (metric: RobustnessCubeMetricId) =>
  metric === 'volume' ? 'Robust Volume' : getRobustnessMetricLabel(metric)

export const formatRobustnessCubeMetricValue = (metric: RobustnessCubeMetricId, value: number) => {
  if (metric === 'volume') return `${Math.round(value)}`
  return formatRobustnessMetricValue(metric, value)
}

export const buildRobustnessCubeParamOptions = (
  results: GridResult[],
  paramColumns: OptimizerParamColumn[],
): RobustnessParamOption[] =>
  paramColumns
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

const scoreResult = (result: GridResult, returnMin: number, returnMax: number) =>
  clamp(
    normalizeRange(result.total_return_pct, returnMin, returnMax) * 0.34 +
      scoreProfitFactor(result.profit_factor ?? 0) * 0.24 +
      scoreDrawdown(result.max_drawdown_pct) * 0.22 +
      scoreTrades(result.num_trades) * 0.2,
  )

const representativeResult = (results: GridResult[], returnMin: number, returnMax: number) =>
  [...results].sort((lhs, rhs) => scoreResult(rhs, returnMin, returnMax) - scoreResult(lhs, returnMin, returnMax))[0]

const metricValueForPoint = (metric: RobustnessCubeMetricId, point: Omit<RobustnessCubePoint, 'metricValue' | 'metricScore'>) => {
  if (metric === 'volume') return point.cubeScore
  if (metric === 'return') return point.totalReturn
  if (metric === 'profit_factor') return point.profitFactor
  if (metric === 'drawdown') return point.drawdown
  if (metric === 'trades') return point.trades
  return point.cubeScore
}

const metricScore = (metric: RobustnessCubeMetricId, value: number, min: number, max: number) => {
  if (metric === 'drawdown') return 100 - normalizeRange(value, min, max)
  if (metric === 'profit_factor') return scoreProfitFactor(value)
  if (metric === 'trades') return scoreTrades(value)
  if (metric === 'stability' || metric === 'volume') return clamp(value)
  return normalizeRange(value, min, max)
}

export const canBuildRobustnessCube = (results: GridResult[], paramColumns: OptimizerParamColumn[]) => {
  const layers = new Set(results.map(layerKey))
  return results.length >= 4 && layers.size >= 2 && buildRobustnessCubeParamOptions(results, paramColumns).length >= 2
}

export const selectRobustnessCubePointKey = (
  model: RobustnessCubeModel,
  currentKey: string | null,
) => (
  currentKey && model.pointByKey.has(currentKey)
    ? currentKey
    : model.stablePoint?.key ?? model.points[0]?.key ?? null
)

export const buildRobustnessCubeLensModel = (
  model: RobustnessCubeModel,
  selectedKey: string | null,
): RobustnessCubeLensModel => {
  const selectedPoint = selectedKey ? model.pointByKey.get(selectedKey) ?? null : null
  const activePoint = selectedPoint ?? model.stablePoint ?? model.bestReturnPoint
  const activeIsBestSpike = Boolean(
    activePoint &&
      activePoint.key === model.bestReturnPoint?.key &&
      activePoint.key !== model.stablePoint?.key,
  )
  const rankedVolumes = [...model.volumes].sort((lhs, rhs) => rhs.volumeScore - lhs.volumeScore)
  const activeVolume =
    activePoint
      ? model.volumes.find((volume) => volume.xKey === activePoint.xKey && volume.yKey === activePoint.yKey) ?? null
      : null
  const activeCluster =
    activeVolume
      ? model.clusters.find((cluster) => cluster.volumeKeys.includes(activeVolume.key)) ?? model.stableCluster
      : model.stableCluster
  const bestReturnDelta =
    model.bestReturnPoint && model.stablePoint
      ? model.bestReturnPoint.totalReturn - model.stablePoint.totalReturn
      : null

  return {
    activeCluster,
    activeIsBestSpike,
    activePoint,
    activeVolume,
    bestReturnDelta,
    rankedVolumes,
    selectedPoint,
  }
}

export const buildRobustnessCubeModel = ({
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
  metric: RobustnessCubeMetricId
}): RobustnessCubeModel | null => {
  const paramOptions = buildRobustnessCubeParamOptions(results, paramColumns)
  if (paramOptions.length < 2) return null

  const layerMap = new Map<string, RobustnessCubeLayer>()
  for (const result of results) {
    const key = layerKey(result)
    if (!layerMap.has(key)) {
      layerMap.set(key, {
        key,
        label: layerLabel(result),
        symbol: result.symbol,
        timeframe: result.timeframe,
      })
    }
  }
  const zLayers = Array.from(layerMap.values()).sort((lhs, rhs) => lhs.label.localeCompare(rhs.label))
  if (zLayers.length < 2) return null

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
    const key = JSON.stringify([xAxisValue.key, yAxisValue.key, layerKey(result)])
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
  const zIndexByKey = new Map(zLayers.map((value, index) => [value.key, index]))

  const rawPoints: Array<Omit<RobustnessCubePoint, 'volumeScore' | 'cubeScore' | 'metricValue' | 'metricScore' | 'supportRatio' | 'supportCount' | 'layerCount'>> = []
  for (const [key, bucket] of grouped.entries()) {
    const [xKey, yKey, zKey] = JSON.parse(key) as [string, string, string]
    const xValue = xValuesByKey.get(xKey)
    const yValue = yValuesByKey.get(yKey)
    const zLayer = layerMap.get(zKey)
    const xIndex = xIndexByKey.get(xKey)
    const yIndex = yIndexByKey.get(yKey)
    const zIndex = zIndexByKey.get(zKey)
    if (!xValue || !yValue || !zLayer || xIndex == null || yIndex == null || zIndex == null) continue

    const result = representativeResult(bucket, returnMin, returnMax)
    rawPoints.push({
      key,
      xKey,
      yKey,
      zKey,
      xIndex,
      yIndex,
      zIndex,
      xLabel: xValue.label,
      yLabel: yValue.label,
      zLabel: zLayer.label,
      result,
      totalReturn: result.total_return_pct,
      profitFactor: result.profit_factor ?? 0,
      drawdown: result.max_drawdown_pct,
      trades: result.num_trades,
      baseScore: scoreResult(result, returnMin, returnMax),
    })
  }

  const rawByVolume = new Map<string, typeof rawPoints>()
  for (const point of rawPoints) {
    const volumeKey = JSON.stringify([point.xKey, point.yKey])
    const bucket = rawByVolume.get(volumeKey)
    if (bucket) bucket.push(point)
    else rawByVolume.set(volumeKey, [point])
  }

  const volumeStats = new Map<string, {
    supportCount: number
    supportRatio: number
    averageBaseScore: number
    bestBaseScore: number
    bestReturn: number
    volumeScore: number
  }>()
  for (const [volumeKey, points] of rawByVolume.entries()) {
    const supportCount = points.filter((point) => (
      point.totalReturn > 0 &&
      point.profitFactor >= 1 &&
      point.trades >= 5
    )).length
    const supportRatio = supportCount / zLayers.length
    const averageBaseScore = average(points.map((point) => point.baseScore))
    const bestBaseScore = Math.max(...points.map((point) => point.baseScore))
    const bestReturn = Math.max(...points.map((point) => point.totalReturn))
    const volumeScore = clamp(averageBaseScore * 0.35 + supportRatio * 100 * 0.5 + bestBaseScore * 0.15)
    volumeStats.set(volumeKey, {
      supportCount,
      supportRatio,
      averageBaseScore,
      bestBaseScore,
      bestReturn,
      volumeScore,
    })
  }

  const enrichedPointsWithoutMetric = rawPoints.map((point) => {
    const volumeKey = JSON.stringify([point.xKey, point.yKey])
    const stats = volumeStats.get(volumeKey)
    const volumeScore = stats?.volumeScore ?? point.baseScore
    return {
      ...point,
      volumeScore,
      cubeScore: clamp(point.baseScore * 0.62 + volumeScore * 0.38),
      supportRatio: stats?.supportRatio ?? 0,
      supportCount: stats?.supportCount ?? 0,
      layerCount: zLayers.length,
    }
  })

  const metricValues = enrichedPointsWithoutMetric.map((point) => metricValueForPoint(metric, point))
  const metricMin = Math.min(...metricValues)
  const metricMax = Math.max(...metricValues)
  const points = enrichedPointsWithoutMetric.map<RobustnessCubePoint>((point) => {
    const value = metricValueForPoint(metric, point)
    return {
      ...point,
      metricValue: value,
      metricScore: metricScore(metric, value, metricMin, metricMax),
    }
  })
  const pointByKey = new Map(points.map((point) => [point.key, point]))
  const pointsByVolume = new Map<string, RobustnessCubePoint[]>()
  for (const point of points) {
    const volumeKey = JSON.stringify([point.xKey, point.yKey])
    const bucket = pointsByVolume.get(volumeKey)
    if (bucket) bucket.push(point)
    else pointsByVolume.set(volumeKey, [point])
  }

  const volumes = Array.from(pointsByVolume.entries()).map<RobustnessCubeVolume>(([key, volumePoints]) => {
    const stats = volumeStats.get(key)
    const [xKey, yKey] = JSON.parse(key) as [string, string]
    const first = volumePoints[0]
    const bestPoint = [...volumePoints].sort((lhs, rhs) => rhs.cubeScore - lhs.cubeScore)[0]
    const weakestPoint = [...volumePoints].sort((lhs, rhs) => lhs.cubeScore - rhs.cubeScore)[0]
    const xIndex = xIndexByKey.get(xKey) ?? first?.xIndex ?? 0
    const yIndex = yIndexByKey.get(yKey) ?? first?.yIndex ?? 0
    return {
      key,
      xKey,
      yKey,
      xIndex,
      yIndex,
      xLabel: first?.xLabel ?? xKey,
      yLabel: first?.yLabel ?? yKey,
      points: volumePoints,
      supportCount: stats?.supportCount ?? 0,
      supportRatio: stats?.supportRatio ?? 0,
      averageReturn: average(volumePoints.map((point) => point.totalReturn)),
      averageProfitFactor: average(volumePoints.map((point) => point.profitFactor)),
      averageDrawdown: average(volumePoints.map((point) => point.drawdown)),
      averageBaseScore: stats?.averageBaseScore ?? 0,
      bestBaseScore: stats?.bestBaseScore ?? 0,
      bestReturn: stats?.bestReturn ?? 0,
      volumeScore: stats?.volumeScore ?? 0,
      bestPoint,
      weakestPoint,
    }
  })

  const stableVolume = [...volumes].sort((lhs, rhs) => rhs.volumeScore - lhs.volumeScore)[0] ?? null
  const bestVolumeScore = Math.max(0, ...volumes.map((volume) => volume.volumeScore))
  const clusterThreshold = Math.max(28, bestVolumeScore * 0.72)
  const clusterCandidateVolumes = volumes.filter((volume) => (
    volume.supportCount > 0 &&
    (volume.volumeScore >= clusterThreshold || volume.supportRatio >= 0.25)
  ))
  if (clusterCandidateVolumes.length === 0 && stableVolume) {
    clusterCandidateVolumes.push(stableVolume)
  }
  const clusterCandidateByKey = new Map(clusterCandidateVolumes.map((volume) => [volume.key, volume]))
  const visitedClusterVolumeKeys = new Set<string>()
  const clusterGroups: RobustnessCubeVolume[][] = []

  for (const startVolume of clusterCandidateVolumes) {
    if (visitedClusterVolumeKeys.has(startVolume.key)) continue
    const queue = [startVolume]
    const group: RobustnessCubeVolume[] = []
    visitedClusterVolumeKeys.add(startVolume.key)

    while (queue.length > 0) {
      const current = queue.shift()
      if (!current) continue
      group.push(current)

      for (const candidate of clusterCandidateByKey.values()) {
        if (visitedClusterVolumeKeys.has(candidate.key)) continue
        const distance =
          Math.abs(candidate.xIndex - current.xIndex) +
          Math.abs(candidate.yIndex - current.yIndex)
        if (distance !== 1) continue
        visitedClusterVolumeKeys.add(candidate.key)
        queue.push(candidate)
      }
    }

    clusterGroups.push(group)
  }

  const clusters = clusterGroups
    .map((clusterVolumes) => {
      const xIndexes = clusterVolumes.map((volume) => volume.xIndex)
      const yIndexes = clusterVolumes.map((volume) => volume.yIndex)
      const xMinIndex = Math.min(...xIndexes)
      const xMaxIndex = Math.max(...xIndexes)
      const yMinIndex = Math.min(...yIndexes)
      const yMaxIndex = Math.max(...yIndexes)
      const boundingArea = Math.max(1, (xMaxIndex - xMinIndex + 1) * (yMaxIndex - yMinIndex + 1))
      const densityRatio = clusterVolumes.length / boundingArea
      const averageReturn = average(clusterVolumes.map((volume) => volume.averageReturn))
      const averageSupportRatio = average(clusterVolumes.map((volume) => volume.supportRatio))
      const averageVolumeScore = average(clusterVolumes.map((volume) => volume.volumeScore))
      const clusterScore = clamp(
        averageVolumeScore * 0.62 +
          averageSupportRatio * 100 * 0.25 +
          densityRatio * 100 * 0.13,
      )
      const bestVolume = [...clusterVolumes].sort((lhs, rhs) => rhs.volumeScore - lhs.volumeScore)[0]
      const weakestVolume = [...clusterVolumes].sort((lhs, rhs) => lhs.volumeScore - rhs.volumeScore)[0]
      return {
        key: clusterVolumes.map((volume) => volume.key).sort().join('|'),
        label: 'Cluster',
        volumeKeys: clusterVolumes.map((volume) => volume.key),
        volumes: clusterVolumes,
        xMinIndex,
        xMaxIndex,
        yMinIndex,
        yMaxIndex,
        zoneCount: clusterVolumes.length,
        densityRatio,
        averageReturn,
        averageSupportRatio,
        averageVolumeScore,
        clusterScore,
        bestVolume,
        weakestVolume,
      }
    })
    .sort((lhs, rhs) => rhs.clusterScore - lhs.clusterScore)
    .map((cluster, index) => ({
      ...cluster,
      label: index === 0 ? 'Stable cluster' : `Cluster ${index + 1}`,
    }))
  const stableCluster = clusters[0] ?? null
  const stablePoint = stableVolume?.bestPoint ?? null
  const bestReturnPoint = [...points].sort((lhs, rhs) => rhs.totalReturn - lhs.totalReturn)[0] ?? null
  const bestReturnVolumeKey = bestReturnPoint ? JSON.stringify([bestReturnPoint.xKey, bestReturnPoint.yKey]) : null
  const overfitRisk = Boolean(
    stableVolume &&
      bestReturnPoint &&
      bestReturnVolumeKey !== stableVolume.key &&
      (bestReturnPoint.supportRatio < 0.34 || bestReturnPoint.supportCount <= 1),
  )
  const coverageRatio = points.length / Math.max(1, xValues.length * yValues.length * zLayers.length)
  const insight = overfitRisk
    ? 'Top return is isolated in the cube. The stronger candidate is the parameter volume that survives across more market/timeframe layers.'
    : stableVolume && stablePoint && bestReturnPoint && bestReturnVolumeKey === stableVolume.key
      ? 'Best return belongs to the strongest cross-layer parameter volume.'
      : 'Use the strongest volume as the live-validation candidate, then inspect its weaker layers.'

  return {
    xParam,
    yParam,
    xValues,
    yValues,
    zLayers,
    points,
    pointByKey,
    volumes,
    clusters,
    stableVolume,
    stableCluster,
    stablePoint,
    bestReturnPoint,
    overfitRisk,
    insight,
    coverageRatio,
  }
}
