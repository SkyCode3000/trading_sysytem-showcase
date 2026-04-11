import type { ScriptCompileStatus } from '../../lib/api'

export type ChipTone = 'muted' | 'ok' | 'running' | 'warn' | 'error'

export type ScriptSelectorViewMode = 'compact' | 'diagnostics'

export type ScriptCompileSnapshot = {
  status: ScriptCompileStatus | null
  compactChips: Array<{ label: string; tone: ChipTone }>
  diagnosticChips: Array<{ label: string; tone: ChipTone }>
  exactDetails: Array<{ label: string; value: string }>
  fastDetails: Array<{ label: string; value: string }>
  summary: string
}
