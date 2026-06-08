import type { GridResult } from '../../lib/api'
import type { RobustnessParamOption } from './gridOptimizerRobustnessMapModel'
import type { OptimizerParamColumn } from './resultsTree'
import type { RobustnessCubeLensModel, RobustnessCubeModel } from './gridOptimizerRobustnessCubeTypes'
import { isFiniteNumber, layerKey, valueKey } from './gridOptimizerRobustnessCubeScoring'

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
