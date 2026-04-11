import type { StrategyCompileStatus } from '../../lib/api'

export type ChipTone = 'muted' | 'ok' | 'running' | 'warn' | 'error'

export type StrategySelectorViewMode = 'compact' | 'diagnostics'

export type StrategyCompileSnapshot = {
  status: StrategyCompileStatus | null
  compactChips: Array<{ label: string; tone: ChipTone }>
  diagnosticChips: Array<{ label: string; tone: ChipTone }>
  exactDetails: Array<{ label: string; value: string }>
  fastDetails: Array<{ label: string; value: string }>
  summary: string
}
