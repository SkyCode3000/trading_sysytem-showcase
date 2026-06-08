import type { GridResult } from '../../lib/api'
import type {
  RobustnessAxisValue,
  RobustnessMetricId,
  RobustnessParamOption,
} from './gridOptimizerRobustnessMapModel'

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
