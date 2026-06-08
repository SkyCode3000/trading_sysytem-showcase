import type { OptimizerExecutionMode, OptimizerGridPresetParamOverride, OptimizerRelativeRange } from './optimizerBaseTypes'

import type { GridOptimizeRequest, OptimizerRunRequestSummary } from './optimizerRunTypes'



export interface OptimizerGridPreset {
  id: string
  script_id: string
  name: string
  param_overrides: Record<string, OptimizerGridPresetParamOverride>
  scope: OptimizerGridPresetScope
  created_at: number
  updated_at: number
}

export interface OptimizerGridPresetListResponse {
  presets: OptimizerGridPreset[]
}

export interface OptimizerGridPresetScope {
  symbols: string[]
  timeframes: string[]
  range?: { from: number; to: number } | null
  lookback?: OptimizerRelativeRange | null
  execution_mode: OptimizerExecutionMode | string
  sort_by: string
  top_k: number
}

export type OptimizerScheduleCadence =
  | { type: 'interval'; every_minutes: number }
  | { type: 'daily'; hour: number; minute: number }
  | { type: 'weekly'; weekdays: number[]; hour: number; minute: number }

export interface OptimizerSchedule {
  id: string
  script_id: string
  name: string
  enabled: boolean
  timezone: string
  cadence: OptimizerScheduleCadence
  request: GridOptimizeRequest
  request_summary: OptimizerRunRequestSummary
  next_run_at?: number | null
  last_run_at?: number | null
  last_error?: string | null
  created_at: number
  updated_at: number
}

export interface OptimizerScheduleListResponse {
  schedules: OptimizerSchedule[]
}

export interface OptimizerScheduleUpsertRequest {
  script_id: string
  name: string
  enabled: boolean
  timezone: string
  cadence: OptimizerScheduleCadence
  request: GridOptimizeRequest
}
