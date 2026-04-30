import type {
  TradingViewIgnoredAttempt,
  TradingViewImportedScript,
} from '../../../lib/api'

export type ImportsWorkspaceTab = 'scout' | 'debug' | 'collector'
export type HealthFilter = 'all' | 'needs-debug' | 'healthy' | 'pending'
export type DebugFocusFilter =
  | 'all'
  | 'parser-gap'
  | 'ir-gap'
  | 'gpu-exact-gap'
  | 'gpu-fast-gap'
  | 'golden-gap'
  | 'xlsx-gap'
  | 'logs-gap'
  | 'table-gap'
  | 'cpu-gpu-exact-gap'
  | 'cpu-fast-gap'
  | 'perf-gap'
  | 'ready'
export type CorpusView = 'imported' | 'ignored' | 'all'
export type ScriptKindFilter = 'all' | 'strategy' | 'indicator' | 'library'
export type CollectorScope =
  | 'everything'
  | 'strategies'
  | 'indicators'
  | 'libraries'
  | 'all-results'
export type CollectorSortMode = 'both' | 'recent' | 'default'
export type CollectorRunMode = 'continuous' | 'single'
export type CollectorServiceStatus = 'unknown' | 'connected' | 'disconnected'
export type VisibleCorpusRow =
  | { kind: 'imported'; key: string; sortTime: number; item: TradingViewImportedScript }
  | { kind: 'ignored'; key: string; sortTime: number; item: TradingViewIgnoredAttempt }

export type PipelineStepTone = 'pass' | 'fail' | 'pending' | 'not_run' | 'warn'

export type PipelineStepSummary = {
  tone: PipelineStepTone
  label: string
  detail?: string | null
}

export type ImportedDebugMatrix = {
  parser: PipelineStepSummary
  ir: PipelineStepSummary
  exact: PipelineStepSummary
  fast: PipelineStepSummary
  goldenCpuStatus: string
  xlsxStatus: string
  logsStatus: string
  tableStatus: string
  cpuGpuExactStatus: string
  cpuGpuFastStatus: string
  perfStatus: string
}

export const IMPORT_ROW_HEIGHT = 80
export const VIRTUAL_OVERSCAN = 8
