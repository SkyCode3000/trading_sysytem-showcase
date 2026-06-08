import type {
  SmartRunDepth,
  SmartRunStage,
  SmartRunStatus,
  SmartRunTimelineItem,
} from './strategyCertificationRun'
import type { StrategyHubSmartRunState } from './StrategyHubSmartRunProgressPanel'

export type WorkspaceSmartRunState = {
  status: SmartRunStatus
  depth?: SmartRunDepth
  stage?: SmartRunStage | string
  label?: string
  message?: string
  detail?: string
  error?: string
  progress?: number
  runId?: string | null
  timeline?: SmartRunTimelineItem[]
  marketFitAttempted?: boolean
  updatedAt?: number
}

export type WorkspaceSmartRuns = Record<string, WorkspaceSmartRunState>

export const applyWorkspaceSmartRunPatch = (
  current: WorkspaceSmartRuns,
  scriptId: string,
  patch: Partial<WorkspaceSmartRunState>,
  updatedAt = Date.now(),
): WorkspaceSmartRuns => ({
  ...current,
  [scriptId]: {
    ...current[scriptId],
    ...patch,
    updatedAt,
  } as WorkspaceSmartRunState,
})

export const removeWorkspaceSmartRun = (
  current: WorkspaceSmartRuns,
  scriptId: string,
): WorkspaceSmartRuns => {
  if (!current[scriptId]) return current
  const next = { ...current }
  delete next[scriptId]
  return next
}

export const toStrategyHubCardSmartRun = (
  smartRun?: WorkspaceSmartRunState,
): StrategyHubSmartRunState | undefined =>
  smartRun
    ? {
        isRunning: smartRun.status === 'running',
        status: smartRun.status,
        label: smartRun.label,
        message: smartRun.message,
        detail: smartRun.detail,
        error: smartRun.error,
        progress: smartRun.progress,
        timeline: smartRun.timeline,
      }
    : undefined
