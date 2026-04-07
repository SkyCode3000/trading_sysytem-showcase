import {
  FolderOpen,
  History,
  MoreHorizontal,
  Play,
  RefreshCw,
  Save,
  Settings2,
  TerminalSquare,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { shallow } from 'zustand/shallow'
import { cn } from '../../lib/cn'
import { runBacktest } from '../../lib/backtestRunner'
import { useAppStore } from '../../store/appStore'
import { useThemeStore } from '../../store/themeStore'
import StrategyCompileArtifactModal, {
  type StrategyCompileArtifactItem,
} from '../strategyCompile/StrategyCompileArtifactModal'
import useStrategyCompileStatus from '../strategyCompile/useStrategyCompileStatus'
import Button from '../ui/Button'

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
      return 'border-[hsl(var(--primary)/0.24)] bg-[hsl(var(--surface-soft)/0.88)] text-[hsl(var(--primary)/0.95)]'
    case 'error':
      return 'border-[hsl(var(--tv-red)/0.36)] bg-[hsl(var(--tv-red)/0.12)] text-[hsl(var(--tv-red))]'
    case 'warn':
      return 'border-[hsl(var(--tv-amber)/0.35)] bg-[hsl(var(--tv-amber)/0.12)] text-[hsl(var(--tv-amber))]'
    case 'ok':
      return 'border-border/80 bg-[hsl(var(--surface-soft)/0.72)] text-foreground'
    default:
      return 'border-border/75 bg-[hsl(var(--surface-soft)/0.4)] text-muted-foreground'
  }
}

function ToolbarDivider() {
  return <div className="mx-1 h-7 w-px shrink-0 bg-border/70" />
}

function ToolbarGroup({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('flex items-center gap-2', className)}>{children}</div>
}

function ToolbarStateChip({
  tone,
  label,
  meta,
  title,
  spinning = false,
}: {
  tone: 'running' | 'error' | 'warn' | 'ok' | 'muted'
  label: string
  meta?: string | null
  title: string
  spinning?: boolean
}) {
  return (
    <div
      className={cn(
        'inline-flex h-[38px] w-[176px] shrink-0 items-center gap-2 rounded-xl border px-3 py-2',
        toneChipClassName(tone)
      )}
      title={title}
    >
      {spinning ? <RefreshCw size={13} className="animate-spin" /> : null}
      <div className="min-w-0 leading-tight">
        <div className="truncate text-[11px] font-semibold">{label}</div>
        {meta ? <div className="truncate text-[10px] text-current/70">{meta}</div> : null}
      </div>
    </div>
  )
}

function ToolbarToggleButton({
  icon,
  label,
  meta,
  active,
  title,
  onClick,
}: {
  icon: ReactNode
  label: string
  meta?: string | null
  active: boolean
  title: string
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      className={cn(
        'inline-flex min-h-[38px] items-center gap-2 rounded-xl border px-3 py-2 text-xs font-medium transition',
        active
          ? 'border-[hsl(var(--primary)/0.24)] bg-[hsl(var(--surface-soft)/0.9)] text-[hsl(var(--primary)/0.95)]'
          : 'border-border/80 bg-[hsl(var(--surface-soft)/0.68)] text-foreground hover:border-border hover:bg-[hsl(var(--surface-soft)/0.82)]'
      )}
    >
      {icon}
      <span>{label}</span>
      {meta ? (
        <span className="rounded-full border border-current/10 bg-background/35 px-2 py-0.5 text-[10px] leading-none text-current/78">
          {meta}
        </span>
      ) : null}
    </button>
  )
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
  const [isArtifactsMenuOpen, setIsArtifactsMenuOpen] = useState(false)
  const [artifactsMenuPosition, setArtifactsMenuPosition] = useState<{ top: number; left: number } | null>(null)
  const [now, setNow] = useState(() => Date.now())
  const artifactsMenuRef = useRef<HTMLDivElement | null>(null)
  const artifactsButtonRef = useRef<HTMLButtonElement | null>(null)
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

  useEffect(() => {
    if (!isArtifactsMenuOpen) return undefined

    const updateMenuPosition = () => {
      const rect = artifactsButtonRef.current?.getBoundingClientRect()
      if (!rect) return
      const menuWidth = 256
      const left = Math.min(rect.left, window.innerWidth - menuWidth - 12)
      setArtifactsMenuPosition({
        top: rect.bottom + 8,
        left: Math.max(12, left),
      })
    }

    updateMenuPosition()

    const handlePointerDown = (event: MouseEvent) => {
      if (artifactsMenuRef.current?.contains(event.target as Node)) return
      if (artifactsButtonRef.current?.contains(event.target as Node)) return
      setIsArtifactsMenuOpen(false)
    }

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsArtifactsMenuOpen(false)
    }

    const handleScroll = () => updateMenuPosition()

    document.addEventListener('mousedown', handlePointerDown)
    document.addEventListener('keydown', handleEscape)
    window.addEventListener('resize', updateMenuPosition)
    window.addEventListener('scroll', handleScroll, true)
    return () => {
      document.removeEventListener('mousedown', handlePointerDown)
      document.removeEventListener('keydown', handleEscape)
      window.removeEventListener('resize', updateMenuPosition)
      window.removeEventListener('scroll', handleScroll, true)
    }
  }, [isArtifactsMenuOpen])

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
      label: 'Compiled',
      meta: formatCompileAge(lastCompileAt),
      tone: 'ok' as const,
      title: lastCompileAt ? 'Last compile' : 'Idle',
    }
  }, [compileDiagnostics, error, isLoading, lastCompileAt, now, runBarsCount, runMode, runStartedAt])

  const pipelineInfo = useMemo(() => {
    if (!currentStrategy) {
      return {
        tone: 'muted' as const,
        badge: 'Unsaved',
        summary: 'Save strategy to generate artifacts',
        title: 'Save the current strategy to start the saved compile pipeline.',
      }
    }
    if (compileStatus.error) {
      return {
        tone: 'error' as const,
        badge: 'Error',
        summary: 'Pipeline status unavailable',
        title: compileStatus.error,
      }
    }
    if (compileStatus.isLoading && !compileStatus.status) {
      return {
        tone: 'running' as const,
        badge: 'Loading',
        summary: 'Checking saved artifacts',
        title: 'Loading saved strategy compile status.',
      }
    }

    const savedStatus = compileStatus.status
    if (!savedStatus) {
      return {
        tone: 'muted' as const,
        badge: 'Saved',
        summary: 'No compile state yet',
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
    const summaryParts = [
      stageLabel(savedStatus.stage),
      savedStatus.cuda_ready ? 'CUDA ready' : savedStatus.cuda_reason ?? 'CUDA pending',
      compileStatus.artifacts.length > 0 ? `${compileStatus.artifacts.length} artifacts` : null,
      typeof savedStatus.version === 'number' ? `v${savedStatus.version}` : null,
      formatCompactTimestamp(savedStatus.updated_at) ? `Updated ${formatCompactTimestamp(savedStatus.updated_at)}` : null,
    ].filter(Boolean)

    return {
      tone: tone as 'error' | 'running' | 'ok' | 'warn',
      badge:
        savedStatus.status === 'failed'
          ? 'Failed'
          : savedStatus.status === 'queued' || savedStatus.status === 'running'
            ? 'Active'
            : savedStatus.cuda_ready
              ? 'Ready'
              : 'Saved',
      summary: summaryParts.join(' • '),
      title: savedStatus.error ?? savedStatus.message ?? stageLabel(savedStatus.stage),
    }
  }, [
    compileStatus.artifacts.length,
    compileStatus.error,
    compileStatus.isLoading,
    compileStatus.status,
    currentStrategy,
  ])

  return (
    <>
      <div className="mb-3 px-1">
        <div className="shell-panel-soft overflow-x-auto rounded-[18px] px-4 py-3">
          <div className="flex min-w-max items-center gap-3">
            <ToolbarGroup>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => openEditorDialog('load')}
                className="min-h-[38px] min-w-[94px] justify-start rounded-xl"
                title="Open saved strategy"
              >
                <FolderOpen size={15} />
                Open
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => openEditorDialog('save')}
                className="min-h-[38px] min-w-[94px] justify-start rounded-xl"
                title="Save current strategy"
              >
                <Save size={15} />
                Save
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => openEditorDialog('history')}
                className="min-h-[38px] min-w-[94px] justify-start rounded-xl"
                title="Open local history"
              >
                <History size={15} />
                History
              </Button>
            </ToolbarGroup>

            <ToolbarDivider />

            <ToolbarGroup>
              <Button
                onClick={handleCompileAndRun}
                disabled={isLoading}
                variant="primary"
                size="sm"
                className="min-h-[38px] min-w-[124px] rounded-xl px-4"
                title="Compile and run full backtest (Ctrl/Cmd+Enter)"
              >
                {isLoading ? (
                  <span className="h-3.5 w-3.5 rounded-full border-2 border-foreground/40 border-t-foreground animate-spin" />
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
                className="min-h-[38px] rounded-xl px-4"
                title="Run full backtest on loaded history"
              >
                Run
              </Button>
              <ToolbarStateChip
                tone={statusInfo.tone}
                label={statusInfo.label}
                meta={statusInfo.meta}
                title={statusInfo.title}
                spinning={statusInfo.tone === 'running'}
              />
            </ToolbarGroup>

            <ToolbarDivider />

            <ToolbarGroup className="min-w-[330px]">
              <div
                className="inline-flex min-h-[38px] min-w-[260px] items-center gap-3 rounded-xl border border-border/80 bg-[hsl(var(--surface-soft)/0.7)] px-3 py-2"
                title={pipelineInfo.title}
              >
                <span
                  className={cn(
                    'inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.12em]',
                    toneChipClassName(pipelineInfo.tone)
                  )}
                >
                  {pipelineInfo.badge}
                </span>
                <div className="min-w-0 leading-tight">
                  <div className="text-[11px] font-semibold text-foreground">Saved pipeline</div>
                  <div className="truncate text-[10px] text-muted-foreground">
                    {pipelineInfo.summary}
                  </div>
                </div>
              </div>

              {compileStatus.artifacts.length > 0 ? (
                <button
                  ref={artifactsButtonRef}
                  type="button"
                  onClick={() => setIsArtifactsMenuOpen((prev) => !prev)}
                  className={cn(
                    'inline-flex min-h-[38px] items-center gap-2 rounded-xl border px-3 py-2 text-xs font-medium transition',
                    isArtifactsMenuOpen
                      ? 'border-[hsl(var(--primary)/0.24)] bg-[hsl(var(--surface-soft)/0.9)] text-[hsl(var(--primary)/0.95)]'
                      : 'border-border/80 bg-[hsl(var(--surface-soft)/0.68)] text-foreground hover:border-border hover:bg-[hsl(var(--surface-soft)/0.82)]'
                  )}
                  title={`${compileStatus.artifacts.length} saved compile artifacts`}
                >
                  <span>Artifacts</span>
                  <span className="rounded-full border border-current/10 bg-background/35 px-2 py-0.5 text-[10px] leading-none text-current/78">
                    {compileStatus.artifacts.length}
                  </span>
                  <MoreHorizontal size={14} />
                </button>
              ) : null}
            </ToolbarGroup>

            <div className="ml-auto flex items-center gap-2">
              <ToolbarToggleButton
                icon={<TerminalSquare size={14} />}
                label="Console"
                meta={`${logCount}`}
                active={isConsoleVisible}
                title="Toggle Pine console"
                onClick={onToggleConsole}
              />
              <ToolbarToggleButton
                icon={<Settings2 size={14} />}
                label="Inspector"
                active={!isInspectorCollapsed}
                title="Toggle strategy inspector (Alt+S)"
                onClick={onToggleInspector}
              />
            </div>
          </div>
        </div>
      </div>

      <StrategyCompileArtifactModal
        artifact={selectedArtifact}
        open={selectedArtifact !== null}
        onClose={() => setSelectedArtifact(null)}
        monacoTheme={monacoTheme}
      />

      {isArtifactsMenuOpen && artifactsMenuPosition && typeof document !== 'undefined'
        ? createPortal(
            <div
              ref={artifactsMenuRef}
              className="fixed z-[120] w-64 rounded-[16px] border border-border/85 bg-[hsl(var(--panel-bg))] p-1 shadow-[0_18px_36px_hsl(var(--shadow)/0.32)]"
              style={{
                top: artifactsMenuPosition.top,
                left: artifactsMenuPosition.left,
              }}
            >
              {compileStatus.artifacts.map((artifact) => (
                <button
                  key={artifact.id}
                  type="button"
                  onClick={() => {
                    setSelectedArtifact(artifact)
                    setIsArtifactsMenuOpen(false)
                  }}
                  className="flex w-full items-center justify-between gap-3 rounded-[12px] px-3 py-2 text-left transition hover:bg-[hsl(var(--surface-soft)/0.5)]"
                  title={`Open ${artifact.file_name}`}
                >
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium text-foreground">
                      {artifact.label}
                    </div>
                    <div className="truncate text-[11px] text-muted-foreground">
                      {artifact.file_name}
                    </div>
                  </div>
                  <span className="shrink-0 text-[10px] uppercase tracking-[0.12em] text-muted-foreground">
                    {artifact.kind}
                  </span>
                </button>
              ))}
            </div>,
            document.body
          )
        : null}
    </>
  )
}
