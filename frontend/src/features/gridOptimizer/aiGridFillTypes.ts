import type { InputSchemaItem } from '../../lib/api'
import type { AiGridFillTarget } from './aiGridFillDensity'
import type { ParamOverride } from './types'

export type AiGridFillScope = {
  symbols: string[]
  timeframes: string[]
  rangeFrom: string
  rangeTo: string
  sortBy: string
  topK: number
}

export type AiGridFillPromptOptions = {
  scriptName: string
  scriptCode?: string
  inputSchema: InputSchemaItem[]
  scope: AiGridFillScope
  target?: AiGridFillTarget
}

export type AiGridFillParamSuggestion = {
  id?: unknown
  input_id?: unknown
  param_id?: unknown
  name?: unknown
  title?: unknown
  label?: unknown
  parameter?: unknown
  enabled?: unknown
  min?: unknown
  max?: unknown
  step?: unknown
  options?: unknown
}

export type AiGridFillApplyResult = {
  enabledCount: number
  inputCombinations: number
  overrides: Record<string, ParamOverride>
  summary: string
}
