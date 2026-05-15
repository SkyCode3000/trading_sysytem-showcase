import type { BacktestRunProgress } from '../../../store/appStore'

export type ToolbarTone = 'running' | 'error' | 'warn' | 'ok' | 'muted'

export type ToolbarStatusInfo = {
  label: string
  meta: string | null
  progress: number | null
  progressIndeterminate: boolean
  tone: Extract<ToolbarTone, 'running' | 'error' | 'ok'>
  title: string
}

export type ToolbarPipelineInfo = {
  tone: ToolbarTone
  badge: string
  summary: string
  title: string
}

export const formatCompactTimestamp = (value?: number | null) => {
  if (!value) return null
  return new Date(value).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  })
}

export const stageLabel = (stage?: string | null) => {
  switch (stage) {
    case 'queued':
      return 'Queued'
    case 'compiling_ir':
      return 'Compiling IR'
    case 'persisting_ir':
      return 'Saving IR'
    case 'checking_cuda_support':
      return 'Checking CUDA'
    case 'prewarming_cuda':
      return 'Building CUDA kernels'
    case 'prewarming_cuda_full':
      return 'Building CUDA full kernel'
    case 'prewarming_cuda_summary':
      return 'Building CUDA summary kernel'
    case 'prewarming_cuda_summary_no_drawdown':
      return 'Building CUDA summary no-drawdown kernel'
    case 'finalizing_artifacts':
      return 'Finalizing artifacts'
    case 'completed':
      return 'Completed'
    case 'failed':
      return 'Failed'
    default:
      return stage ?? 'Idle'
  }
}

const formatCompileAge = (timestamp: number | null) => {
  if (!timestamp) return 'Idle'
  const diffMs = Date.now() - timestamp
  const seconds = Math.floor(diffMs / 1000)
  if (seconds < 30) return 'just now'
  if (seconds < 60) return `${seconds}s ago`
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return `${minutes}m ago`
  const hours = Math.floor(minutes / 60)
  return `${hours}h ago`
}

const formatNumber = (value: number) => Math.round(value).toLocaleString('en-US')

const formatBarsPerSec = (value?: number | null) => {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return null
  if (value >= 1000) return `${(value / 1000).toFixed(1)}k bars/s`
  return `${Math.round(value)} bars/s`
}

export const buildToolbarStatusInfo = ({
  compileDiagnostics,
  error,
  isLoading,
  lastCompileAt,
  now,
  runBarsCount,
  runMode,
  runProgress,
  runStartedAt,
}: {
  compileDiagnostics: Array<{ severity?: string | null }>
  error: string | null
  isLoading: boolean
  lastCompileAt: number | null
  now: number
  runBarsCount: number | null
  runMode: 'loaded' | null
  runProgress: BacktestRunProgress | null
  runStartedAt: number | null
}): ToolbarStatusInfo => {
  if (isLoading) {
    const elapsedSec =
      typeof runStartedAt === 'number' ? Math.max(0, (now - runStartedAt) / 1000) : 0
    const barsLabel =
      typeof runBarsCount === 'number' && runBarsCount > 0 ? `${runBarsCount} bars` : null
    const processedBars = runProgress?.processedBars
    const totalBars = runProgress?.totalBars
    const hasProcessedBars =
      typeof processedBars === 'number' &&
      typeof totalBars === 'number' &&
      totalBars > 0 &&
      processedBars > 0
    const processedLabel =
      hasProcessedBars
        ? `${formatNumber(processedBars)} / ${formatNumber(totalBars)} bars`
        : typeof totalBars === 'number' && totalBars > 0
          ? `${formatNumber(totalBars)} bars`
          : barsLabel
    const speedLabel = formatBarsPerSec(runProgress?.speedBarsPerSec)
    const waitingForEngineProgress =
      Boolean(runProgress) &&
      runProgress?.stage === 'backtest' &&
      runProgress?.label === 'Engine run' &&
      !hasProcessedBars &&
      !speedLabel
    const stageLabelText = runProgress
      ? `${runProgress.label} ${runProgress.step}/${runProgress.totalSteps}`
      : 'Full recalculate'
    return {
      label: `Backtest ${elapsedSec.toFixed(1)}s`,
      meta:
        [
          stageLabelText,
          processedLabel,
          waitingForEngineProgress ? 'kernel active' : speedLabel,
        ]
          .filter(Boolean)
          .join(' | ') || null,
      progress: runProgress?.progress ?? null,
      progressIndeterminate: waitingForEngineProgress,
      tone: 'running',
      title: `${runProgress?.detail ?? `Running full backtest on ${runMode === 'loaded' ? 'loaded history' : 'history'}`}${runProgress ? ` (${runProgress.step}/${runProgress.totalSteps})` : ''}${processedLabel ? ` | ${processedLabel}` : ''}${speedLabel ? ` | ${speedLabel}` : ''}`,
    }
  }
  if (error) {
    return {
      label: 'Error',
      meta: null,
      progress: null,
      progressIndeterminate: false,
      tone: 'error',
      title: error,
    }
  }
  const errorCount = compileDiagnostics.filter((diag) => diag.severity === 'error').length
  if (errorCount > 0) {
    return {
      label: `${errorCount} errors`,
      meta: null,
      progress: null,
      progressIndeterminate: false,
      tone: 'error',
      title: 'Compilation errors',
    }
  }
  if (!lastCompileAt) {
    return {
      label: 'Idle',
      meta: null,
      progress: null,
      progressIndeterminate: false,
      tone: 'ok',
      title: 'Idle',
    }
  }
  return {
    label: 'Compiled',
    meta: formatCompileAge(lastCompileAt),
    progress: null,
    progressIndeterminate: false,
    tone: 'ok',
    title: lastCompileAt ? 'Last compile' : 'Idle',
  }
}

type SavedCompileStatus = {
  cuda_ready?: boolean | null
  cuda_reason?: string | null
  error?: string | null
  message?: string | null
  stage?: string | null
  status?: string | null
  updated_at?: number | null
  version?: number | null
}

export const buildToolbarPipelineInfo = ({
  artifactsCount,
  currentScriptSaved,
  error,
  isLoading,
  status,
}: {
  artifactsCount: number
  currentScriptSaved: boolean
  error: string | null
  isLoading: boolean
  status: SavedCompileStatus | null
}): ToolbarPipelineInfo => {
  if (!currentScriptSaved) {
    return {
      tone: 'muted',
      badge: 'Unsaved',
      summary: 'Save script to generate artifacts',
      title: 'Save the current script to start the saved compile pipeline.',
    }
  }
  if (error) {
    return {
      tone: 'error',
      badge: 'Error',
      summary: 'Pipeline status unavailable',
      title: error,
    }
  }
  if (isLoading && !status) {
    return {
      tone: 'running',
      badge: 'Loading',
      summary: 'Checking saved artifacts',
      title: 'Loading saved script compile status.',
    }
  }

  if (!status) {
    return {
      tone: 'muted',
      badge: 'Saved',
      summary: 'No compile state yet',
      title: 'No saved compile status is available for this strategy yet.',
    }
  }

  const tone =
    status.status === 'failed'
      ? 'error'
      : status.status === 'queued' || status.status === 'running'
        ? 'running'
        : status.cuda_ready
          ? 'ok'
          : 'warn'
  const updatedAtLabel = formatCompactTimestamp(status.updated_at)
  const summaryParts = [
    stageLabel(status.stage),
    status.cuda_ready ? 'CUDA ready' : status.cuda_reason ?? 'CUDA pending',
    artifactsCount > 0 ? `${artifactsCount} artifacts` : null,
    typeof status.version === 'number' ? `v${status.version}` : null,
    updatedAtLabel ? `Updated ${updatedAtLabel}` : null,
  ].filter(Boolean)

  return {
    tone,
    badge:
      status.status === 'failed'
        ? 'Failed'
        : status.status === 'queued' || status.status === 'running'
          ? 'Active'
          : status.cuda_ready
            ? 'Ready'
            : 'Saved',
    summary: summaryParts.join(' | '),
    title: status.error ?? status.message ?? stageLabel(status.stage),
  }
}
