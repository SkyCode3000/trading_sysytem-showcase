import type {
  GridOptimizeRequest,
  GridResult,
  InputSchemaItem,
  OptimizerAdaptiveDiagnostics,
  OptimizerRunSummary,
} from '../../lib/api'

export type OptimizerResultsView = 'table' | 'robustness' | 'cube'

export interface GridOptimizerResultsPanelProps {
  resultsPortal?: HTMLElement | null
  results: GridResult[]
  totalConfigs: number
  evaluatedConfigs?: number | null
  searchExhaustive?: boolean | null
  adaptiveDiagnostics?: OptimizerAdaptiveDiagnostics | null
  executionTime: number
  activeRunId: string | null
  activeRunSummary: OptimizerRunSummary | null
  activeRunSpeed: number | null
  activeRunEtaMs: number | null
  activeRunQueuePosition: number | null
  activeRunRequest: GridOptimizeRequest | null
  activeRunInputSchema: InputSchemaItem[]
  scriptCode?: string | null
  statusClock: number
  onOpenNewRun?: () => void
  onOpenResultInStudio?: (result: GridResult) => void
  onCreateBotFromResult?: (result: GridResult) => void
}
