import type { GridResult } from '../../lib/api'

export interface OptimizerParamColumn {
  id: string
  label: string
}

export interface OptimizerIndexedResult {
  index: number
  result: GridResult
}

export interface OptimizerTimeframeGroup {
  key: string
  timeframe: string
  rows: OptimizerIndexedResult[]
  bestResult: GridResult | null
}

export interface OptimizerSymbolGroup {
  symbol: string
  rows: OptimizerIndexedResult[]
  timeframes: OptimizerTimeframeGroup[]
  bestResult: GridResult | null
}

export type OptimizerResultsSortDirection = 'asc' | 'desc'
export type OptimizerResultsMetricSortKey =
  | 'total_return_pct'
  | 'num_trades'
  | 'win_rate'
  | 'max_drawdown_pct'
  | 'sharpe_ratio'
  | 'profit_factor'
export type OptimizerResultsSortKey =
  | 'rank'
  | OptimizerResultsMetricSortKey
  | `param:${string}`

export interface OptimizerResultsSortState {
  key: OptimizerResultsSortKey
  direction: OptimizerResultsSortDirection
}
