import { formatRobustnessMetricValue, getRobustnessMetricLabel } from './gridOptimizerRobustnessMapModel'
import type { RobustnessCubeMetricId } from './gridOptimizerRobustnessCubeTypes'

export const getRobustnessCubeMetricLabel = (metric: RobustnessCubeMetricId) =>
  metric === 'volume' ? 'Robust Volume' : getRobustnessMetricLabel(metric)

export const formatRobustnessCubeMetricValue = (metric: RobustnessCubeMetricId, value: number) => {
  if (metric === 'volume') return `${Math.round(value)}`
  return formatRobustnessMetricValue(metric, value)
}
