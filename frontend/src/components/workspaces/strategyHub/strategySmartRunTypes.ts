import type { StrategyControlSnapshot } from '../../../lib/api'
import type { SmartRunDepth } from './strategySmartRunPlanning'

export type SmartRunStage =
  | 'opening'
  | 'compile'
  | 'baseline'
  | 'passport'
  | 'scan_prepare'
  | 'scan_running'
  | 'verify_exact'
  | 'bot_draft'
  | 'done'
  | 'blocked'
  | 'error'

export type SmartRunStatus = 'running' | 'done' | 'error' | 'paused'

export type SmartRunUpdate = {
  status?: SmartRunStatus
  stage: SmartRunStage
  label: string
  message: string
  detail?: string
  marketFitAttempted?: boolean
  progress?: number
  runId?: string | null
  snapshot?: StrategyControlSnapshot
}

export type SmartRunResult = {
  status: SmartRunStatus
  message: string
  stage: SmartRunStage
  label: string
  detail?: string
  progress: number
  runId?: string | null
  snapshot: StrategyControlSnapshot
}

export type SmartRunCallbacks = {
  onUpdate?: (update: SmartRunUpdate) => void
}

export type SmartRunOptions = {
  depth?: SmartRunDepth
  marketFitAttempted?: boolean
}
