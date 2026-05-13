import type { ComponentType } from 'react'

export type GpuModeStatus = {
  disabled: boolean
  summary: string
  details: string[]
}

export type OptimizerModalMode = 'manual' | 'schedule'

export type ScheduleCadenceKind = 'interval' | 'daily' | 'weekly'

export type DateTimePickerComponent = ComponentType<{
  value: string
  onChange: (value: string) => void
  placeholder?: string
  prefixLabel?: string
}>

export type OptimizerSelectOption = string | number | boolean

export interface NumericParamOverride {
  enabled: boolean
  kind: 'numeric'
  min: number
  max: number
  step: number
  fixedValue: number
}

export interface SelectParamOverride {
  enabled: boolean
  kind: 'select'
  options: OptimizerSelectOption[]
}

export interface ReadonlyParamOverride {
  enabled: boolean
  kind: 'readonly'
}

export type ParamOverride = NumericParamOverride | SelectParamOverride | ReadonlyParamOverride

export type OptimizerPreparedOverrides = {
  overrides: Record<string, import('../../lib/api').ParamRangeOverride>
  enabled: Array<{ id: string; label: string; count: number }>
  invalidReasons: string[]
}

export type OptimizerSpaceEstimate = {
  inputCombinations: bigint
  marketSlots: bigint
  totalConfigs: bigint
  exceedsBackendLimit: boolean
  isLarge: boolean
  topDimensions: Array<{ id: string; label: string; count: number }>
}

export type QueueTiming = {
  position: number
  etaMs: number | null
}
