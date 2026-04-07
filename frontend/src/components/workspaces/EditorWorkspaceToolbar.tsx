import {
  ChevronLeft,
  ChevronRight,
  FolderOpen,
  History,
  Play,
  RefreshCw,
  Save,
  Settings2,
  TerminalSquare,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { shallow } from 'zustand/shallow'
import { runBacktest } from '../../lib/backtestRunner'
import { useAppStore } from '../../store/appStore'
import { useThemeStore } from '../../store/themeStore'
import Button from '../ui/Button'
import StrategyCompileArtifactModal, {
  type StrategyCompileArtifactItem,
} from '../strategyCompile/StrategyCompileArtifactModal'
import useStrategyCompileStatus from '../strategyCompile/useStrategyCompileStatus'

const formatPercent = (value?: number | null) => {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null
  return `${Math.round(Math.max(0, Math.min(1, value)) * 100)}%`
}

const formatCompactTimestamp = (value?: number | null) => {
  if (!value) return null
  return new Date(value).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  })
}

const stageLabel = (stage?: string | null) => {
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

const toneChipClassName = (tone: 'running' | 'error' | 'warn' | 'ok' | 'muted') => {
  switch (tone) {
    case 'running':
      return 'border-[hsl(var(--primary)/0.4)] bg-[hsl(var(--primary)/0.12)] text-[hsl(var(--primary))]'
    case 'error':
      return 'border-[hsl(var(--tv-red)/0.4)] bg-[hsl(var(--tv-red)/0.12)] text-[hsl(var(--tv-red))]'
    case 'warn':
      return 'border-[hsl(var(--tv-amber)/0.4)] bg-[hsl(var(--tv-amber)/0.12)] text-[hsl(var(--tv-amber))]'
    case 'ok':
      return 'border-border/80 bg-[hsl(var(--surface-soft)/0.52)] text-foreground'
    default:
      return 'border-border/80 bg-[hsl(var(--muted))] text-[hsl(var(--muted-foreground))]'
  }
}

export default function EditorWorkspaceToolbar({
  isInspectorCollapsed,
  onToggleInspector,
  isConsoleVisible,
  onToggleConsole,
}: {
  isInspectorCollapsed: boolean
  onToggleInspector: () => void
  isConsoleVisible: boolean
  onToggleConsole: () => void
}) {
  const {
    compileDiagnostics,
    error,
    currentStrategy,
    openEditorDialog,
    isLoading,
    lastCompileKey,
    logCount,
    runBarsCount,
    runMode,
    runStartedAt,
  } = useAppStore(
    (state) => ({
      compileDiagnostics: state.compileDiagnostics,
      error: state.error,
      currentStrategy: state.currentStrategy,
      openEditorDialog: state.openEditorDialog,
      isLoading: state.isLoading,
      lastCompileKey: state.lastCompileKey,
      logCount: (state.compileLog?.length ?? 0) + (state.result?.runtimeLogs?.length ?? 0),
      runBarsCount: state.runBarsCount,
      runMode: state.runMode,
      runStartedAt: state.runStartedAt,
    }),
    shallow
  )
  const { themeId } = useThemeStore((state) => ({ themeId: state.themeId }), shallow)
  const [lastCompileAt, setLastCompileAt] = useState<number | null>(null)
  const [selectedArtifact, setSelectedArtifact] = useState<StrategyCompileArtifactItem | null>(null)
  const [now, setNow] = useState(() => Date.now())
  const compileStatus = useStrategyCompileStatus(
    currentStrategy ? { id: currentStrategy.id, name: currentStrategy.name } : null
  )

  const monacoTheme =
    themeId === 'light-pro' ? 'tv-light' : themeId === 'contrast' ? 'tv-contrast' : 'tv-dark'

  useEffect(() => {
    if (!isLoading && lastCompileKey) {
      setLastCompileAt(Date.now())
    }
  }, [isLoading, lastCompileKey])

  useEffect(() => {
    if (!selectedArtifact) return
    const stillExists = compileStatus.artifacts.some((artifact) => artifact.id === selectedArtifact.id)
    if (!stillExists) {
      setSelectedArtifact(null)
    }
  }, [compileStatus.artifacts, selectedArtifact])

  useEffect(() => {
    if (!isLoading) return
    const timer = window.setInterval(() => {
      setNow(Date.now())
    }, 200)
    return () => window.clearInterval(timer)
  }, [isLoading])

  const handleCompileAndRun = useCallback(async () => {
    await runBacktest({ forceCompile: true, historyScope: 'loaded' })
  }, [])

  const handleRunLoadedHistory = useCallback(async () => {
    await runBacktest({ historyScope: 'loaded' })
  }, [])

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

  const statusInfo = useMemo(() => {
    if (isLoading) {
      const elapsedSec =
        typeof runStartedAt === 'number' ? Math.max(0, (now - runStartedAt) / 1000) : 0
      const barsLabel =
        typeof runBarsCount === 'number' && runBarsCount > 0 ? `${runBarsCount} bars` : null
      return {
        label: `Backtest ${elapsedSec.toFixed(1)}s`,
        meta: barsLabel ?? null,
        tone: 'running' as const,
        title: `Running full backtest on ${runMode === 'loaded' ? 'loaded history' : 'history'}${barsLabel ? ` (${barsLabel})` : ''}`,
      }
    }
    if (error) {
      return { label: 'Error', meta: null, tone: 'error' as const, title: error }
    }
    const errorCount = compileDiagnostics.filter((diag) => diag.severity === 'error').length
    const warnCount = compileDiagnostics.filter(
      (diag) => diag.severity === 'warn' || diag.severity === 'warning'
    ).length
    if (errorCount > 0) {
      return {
        label: `${errorCount} errors`,
        meta: null,
        tone: 'error' as const,
        title: 'Compilation errors',
      }
    }
    if (warnCount > 0) {
      return {
        label: `${warnCount} warnings`,
        meta: null,
        tone: 'warn' as const,
        title: 'Compilation warnings',
      }
    }
    if (!lastCompileAt) {
      return { label: 'Idle', meta: null, tone: 'ok' as const, title: 'Idle' }
    }
    return {
      label: `Compiled ${formatCompileAge(lastCompileAt)}`,
      meta: null,
      tone: 'ok' as const,
      title: lastCompileAt ? 'Last compile' : 'Idle',
    }
  }, [compileDiagnostics, error, isLoading, lastCompileAt, now, runBarsCount, runMode, runStartedAt])

  const pipelineInfo = useMemo(() => {
    if (!currentStrategy) {
      return {
        tone: 'muted' as const,
        badge: 'Saved pipeline',
        stage: 'Save strategy to generate artifacts',
        progress: null,
        version: null,
        irId: null,
        cuda: 'Unsaved',
        updatedAt: null,
        title: 'Save the current strategy to start the saved compile pipeline.',
      }
    }
    if (compileStatus.error) {
      return {
        tone: 'error' as const,
        badge: 'Pipeline error',
        stage: 'Status unavailable',
        progress: null,
        version: null,
        irId: null,
        cuda: 'Unknown',
        updatedAt: null,
        title: compileStatus.error,
      }
    }
    if (compileStatus.isLoading && !compileStatus.status) {
      return {
        tone: 'running' as const,
        badge: 'Pipeline loading',
        stage: 'Checking saved artifacts',
        progress: null,
        version: null,
        irId: null,
        cuda: 'Pending',
        updatedAt: null,
        title: 'Loading saved strategy compile status.',
      }
    }
    const savedStatus = compileStatus.status
    if (!savedStatus) {
      return {
        tone: 'muted' as const,
        badge: 'Saved pipeline',
        stage: 'No compile state yet',
        progress: null,
        version: null,
        irId: null,
        cuda: 'Pending',
        updatedAt: null,
        title: 'No saved compile status is available for this strategy yet.',
      }
    }
    const tone =
      savedStatus.status === 'failed'
        ? 'error'
        : savedStatus.status === 'queued' || savedStatus.status === 'running'
          ? 'running'
          : savedStatus.cuda_ready
            ? 'ok'
            : 'warn'
    return {
      tone: tone as 'error' | 'running' | 'ok' | 'warn',
      badge:
        savedStatus.status === 'failed'
          ? 'Pipeline failed'
          : savedStatus.status === 'queued' || savedStatus.status === 'running'
            ? 'Pipeline active'
            : savedStatus.cuda_ready
              ? 'Pipeline ready'
              : 'Pipeline saved',
      stage: stageLabel(savedStatus.stage),
      progress: formatPercent(savedStatus.progress),
      version: savedStatus.version,
      irId: savedStatus.ir_id ?? null,
      cuda: savedStatus.cuda_ready ? 'CUDA ready' : savedStatus.cuda_reason ?? 'CUDA not ready',
      updatedAt: formatCompactTimestamp(savedStatus.updated_at),
      title: savedStatus.error ?? savedStatus.message ?? stageLabel(savedStatus.stage),
    }
  }, [
    compileStatus.error,
    compileStatus.isLoading,
    compileStatus.status,
    currentStrategy,
  ])

  return (
    <>
      <div className="mb-3 px-1">
        <div className="shell-panel-soft overflow-x-auto rounded-[18px] px-4 py-3">
          <div className="flex min-w-max items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => openEditorDialog('load')}
              className="min-h-[38px] min-w-[96px] justify-start rounded-lg"
              title="Open saved strategy"
            >
              <FolderOpen size={15} />
              Open
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => openEditorDialog('save')}
              className="min-h-[38px] min-w-[96px] justify-start rounded-lg"
              title="Save current strategy"
            >
              <Save size={15} />
              Save
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => openEditorDialog('history')}
              className="min-h-[38px] min-w-[96px] justify-start rounded-lg"
              title="Open local history"
            >
              <History size={15} />
              History
            </Button>

            <div className="mx-1 h-6 w-px shrink-0 bg-border/80" />

            <Button
              onClick={handleCompileAndRun}
              disabled={isLoading}
              variant="primary"
              size="sm"
              className="min-h-[38px] min-w-[120px] rounded-lg px-4"
              title="Compile and run full backtest (Ctrl/Cmd+Enter)"
            >
              {isLoading ? (
                <span className="h-3.5 w-3.5 border-2 border-foreground/40 border-t-foreground rounded-full animate-spin" />
              ) : (
                <Play size={14} fill="currentColor" />
              )}
              {isLoading ? 'Running...' : 'Compile & Run'}
            </Button>
            <Button
              onClick={handleRunLoadedHistory}
              disabled={isLoading}
              variant="secondary"
              size="sm"
              className="min-h-[38px] rounded-lg px-4"
              title="Run full backtest on loaded history"
            >
              {isLoading ? 'Running...' : 'Run'}
            </Button>

            <div
              className={`ml-1 inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-[11px] font-medium ${toneChipClassName(statusInfo.tone)}`}
              title={statusInfo.title}
            >
              {statusInfo.tone === 'running' ? (
                <RefreshCw size={13} className="animate-spin" />
              ) : null}
              <span>{statusInfo.label}</span>
              {statusInfo.meta ? (
                <span className="rounded-full border border-current/15 bg-[hsl(var(--surface-soft)/0.4)] px-2 py-0.5 text-[10px] leading-none text-current/80">
                  {statusInfo.meta}
                </span>
              ) : null}
            </div>

            <div className="mx-1 h-6 w-px shrink-0 bg-border/80" />

            <div
              className={`rounded-lg border px-3 py-2 text-[11px] font-medium ${toneChipClassName(pipelineInfo.tone)}`}
              title={pipelineInfo.title}
            >
              {pipelineInfo.badge}
            </div>
            <div
              className="rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.52)] px-3 py-2 text-[11px] font-medium text-foreground"
              title={pipelineInfo.title}
            >
              {pipelineInfo.stage}
            </div>
            {pipelineInfo.progress ? (
              <div className="rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.52)] px-3 py-2 text-[11px] font-medium text-foreground">
                {pipelineInfo.progress}
              </div>
            ) : null}
            {typeof pipelineInfo.version === 'number' ? (
              <div className="rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.52)] px-3 py-2 text-[11px] font-medium text-foreground">
                v{pipelineInfo.version}
              </div>
            ) : null}
            {pipelineInfo.irId ? (
              <div
                className="max-w-[220px] truncate rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.52)] px-3 py-2 text-[11px] font-medium text-foreground"
                title={pipelineInfo.irId}
              >
                IR {pipelineInfo.irId}
              </div>
            ) : null}
            <div
              className={`rounded-lg border px-3 py-2 text-[11px] font-medium ${
                compileStatus.status?.cuda_ready
                  ? 'border-border/70 bg-[hsl(var(--surface-soft)/0.52)] text-foreground'
                  : 'border-[hsl(var(--tv-amber)/0.35)] bg-[hsl(var(--tv-amber)/0.12)] text-[hsl(var(--tv-amber))]'
              }`}
              title={pipelineInfo.cuda}
            >
              {compileStatus.status?.cuda_ready ? 'CUDA ready' : 'CUDA pending'}
            </div>
            <div
              className="rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.52)] px-3 py-2 text-[11px] font-medium text-foreground"
              title={`${compileStatus.artifacts.length} saved artifacts`}
            >
              {compileStatus.artifacts.length} artifacts
            </div>
            {pipelineInfo.updatedAt ? (
              <div className="rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.52)] px-3 py-2 text-[11px] font-medium text-[hsl(var(--muted-foreground))]">
                Updated {pipelineInfo.updatedAt}
              </div>
            ) : null}

            {compileStatus.artifacts.map((artifact) => (
              <button
                key={artifact.id}
                type="button"
                onClick={() => setSelectedArtifact(artifact)}
                className="inline-flex min-h-[34px] items-center rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.56)] px-3 text-[12px] font-medium text-foreground transition hover:border-[hsl(var(--primary)/0.45)] hover:text-[hsl(var(--primary))]"
                title={`Open ${artifact.file_name}`}
              >
                {artifact.label}
              </button>
            ))}

            <div className="mx-1 h-6 w-px shrink-0 bg-border/80" />

            <button
              type="button"
              onClick={onToggleConsole}
              className="inline-flex min-h-[38px] items-center gap-2 rounded-lg border border-border/80 bg-[hsl(var(--surface-soft)/0.72)] px-3 py-2 text-xs font-medium text-foreground transition hover:border-primary/25 hover:bg-[hsl(var(--surface-soft)/0.9)]"
              title="Toggle Pine console"
            >
              <TerminalSquare size={14} />
              <span>{isConsoleVisible ? 'Hide logs' : 'Show logs'}</span>
              <span className="rounded-full border border-border/70 bg-[hsl(var(--surface-soft)/0.52)] px-2 py-0.5 text-[10px] leading-none text-muted-foreground">
                {logCount}
              </span>
            </button>

            <button
              type="button"
              onClick={onToggleInspector}
              className="inline-flex min-h-[38px] items-center gap-2 rounded-lg border border-border/80 bg-[hsl(var(--surface-soft)/0.72)] px-3 py-2 text-xs font-medium text-foreground transition hover:border-primary/25 hover:bg-[hsl(var(--surface-soft)/0.9)]"
              title="Toggle strategy inspector (Alt+S)"
            >
              <Settings2 size={14} />
              <span>{isInspectorCollapsed ? 'Show inspector' : 'Hide inspector'}</span>
              {isInspectorCollapsed ? <ChevronLeft size={14} /> : <ChevronRight size={14} />}
            </button>
          </div>
        </div>
      </div>

      <StrategyCompileArtifactModal
        artifact={selectedArtifact}
        open={selectedArtifact !== null}
        onClose={() => setSelectedArtifact(null)}
        monacoTheme={monacoTheme}
      />
    </>
  )
}
