

export interface ExtractInputsResponse {
  inputs: InputSchemaItem[]
  is_strategy: boolean
}

export type OptimizerExecutionMode = 'cpu' | 'cpu_adaptive' | 'gpu_fast' | 'gpu_full_parity'

export type OptimizerAdaptiveQualityPolicy = 'off' | 'auto' | 'verified'

export type OptimizerAdaptiveConfidence = 'unknown' | 'low' | 'medium' | 'high'

export type OptimizerAdaptiveRecommendation = 'accept' | 'increase_budget' | 'run_exact' | 'run_gpu_exact'

export type OptimizerStrategyHealthState = 'enabled' | 'reduced' | 'watchlist' | 'disabled'

export type OptimizerStrategyHealthWindowId = 'short' | 'mid' | 'long'

export type OptimizerRelativeRangeUnit = 'hour' | 'day' | 'week' | 'month'

export interface OptimizerRelativeRange {
  amount: number
  unit: OptimizerRelativeRangeUnit
}

export type ParamRangeOverride =
  | { min: number; max: number; step: number }
  | { options: unknown[] }

export type OptimizerGridPresetParamOverride =
  | { enabled: boolean; kind: 'numeric'; min: number; max: number; step: number; fixedValue?: number }
  | { enabled: boolean; kind: 'select'; options: Array<string | number | boolean> }
  | { enabled: boolean; kind: 'readonly' }

export interface InputSchemaItem {
  id: string
  title: string
  param_type: string
  input_kind?: string
  default_value: unknown
  min?: number
  max?: number
  step?: number
  options?: Array<string | number | boolean>
}

export interface GridResult {
  symbol: string
  timeframe: string
  inputs: Record<string, unknown>
  net_profit: number
  total_return_pct: number
  num_trades: number
  win_rate: number
  max_drawdown_pct: number
  sharpe_ratio: number
  profit_factor: number
}

// в”Ђв”Ђв”Ђ Sandbox в”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђв”Ђ
