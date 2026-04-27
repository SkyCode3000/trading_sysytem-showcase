import {
  FolderOpen,
  History,
  MoreHorizontal,
  Play,
  Save,
  Settings2,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { shallow } from 'zustand/shallow'
import { cn } from '../../lib/cn'
import { runBacktest } from '../../lib/backtestRunner'
import { useAppStore } from '../../store/appStore'
import { useThemeStore } from '../../store/themeStore'
import ScriptCompileArtifactModal, {
  type ScriptCompileArtifactItem,
} from '../scriptCompile/ScriptCompileArtifactModal'
import useScriptCompileStatus from '../scriptCompile/useScriptCompileStatus'
import Button from '../ui/Button'
import {
  buildToolbarPipelineInfo,
  buildToolbarStatusInfo,
} from './editorWorkspace/editorToolbarModel'
import {
  ToolbarDivider,
  ToolbarGroup,
  ToolbarStateChip,
  ToolbarToggleButton,
} from './editorWorkspace/EditorWorkspaceToolbarUi'
import { toneChipClassName } from './editorWorkspace/editorToolbarClasses'

export default function EditorWorkspaceToolbar({
  isInspectorCollapsed,
  onToggleInspector,
}: {
  isInspectorCollapsed: boolean
  onToggleInspector: () => void
}) {
  const {
    compileDiagnostics,
    error,
    currentScript,
    openEditorDialog,
    isLoading,
    lastCompileKey,
    runBarsCount,
    runMode,
    runStartedAt,
  } = useAppStore(
    (state) => ({
      compileDiagnostics: state.compileDiagnostics,
      error: state.error,
      currentScript: state.currentScript,
      openEditorDialog: state.openEditorDialog,
      isLoading: state.isLoading,
      lastCompileKey: state.lastCompileKey,
      runBarsCount: state.runBarsCount,
      runMode: state.runMode,
      runStartedAt: state.runStartedAt,
    }),
    shallow
  )
  const { themeId } = useThemeStore((state) => ({ themeId: state.themeId }), shallow)
  const [lastCompileAt, setLastCompileAt] = useState<number | null>(null)
  const [selectedArtifact, setSelectedArtifact] = useState<ScriptCompileArtifactItem | null>(null)
  const [isArtifactsMenuOpen, setIsArtifactsMenuOpen] = useState(false)
  const [artifactsMenuPosition, setArtifactsMenuPosition] = useState<{ top: number; left: number } | null>(null)
  const [now, setNow] = useState(() => Date.now())
  const artifactsMenuRef = useRef<HTMLDivElement | null>(null)
  const artifactsButtonRef = useRef<HTMLButtonElement | null>(null)
  const compileStatus = useScriptCompileStatus(
    currentScript ? { id: currentScript.id, name: currentScript.name } : null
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

  const statusInfo = useMemo(
    () =>
      buildToolbarStatusInfo({
        compileDiagnostics,
        error,
        isLoading,
        lastCompileAt,
        now,
        runBarsCount,
        runMode,
        runStartedAt,
      }),
    [compileDiagnostics, error, isLoading, lastCompileAt, now, runBarsCount, runMode, runStartedAt],
  )

  const pipelineInfo = useMemo(
    () =>
      buildToolbarPipelineInfo({
        artifactsCount: compileStatus.artifacts.length,
        currentScriptSaved: Boolean(currentScript),
        error: compileStatus.error,
        isLoading: compileStatus.isLoading,
        status: compileStatus.status,
      }),
    [
      compileStatus.artifacts.length,
      compileStatus.error,
      compileStatus.isLoading,
      compileStatus.status,
      currentScript,
    ],
  )

  return (
    <>
      <div className="mb-3 px-1">
        <div className="shell-panel-soft overflow-visible rounded-[18px] px-3 py-3 lg:overflow-x-auto lg:px-4">
          <div className="flex min-w-0 flex-wrap items-center gap-2 lg:min-w-max lg:flex-nowrap lg:gap-3">
            <ToolbarGroup className="flex-wrap">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => openEditorDialog('load')}
                className="min-h-[38px] min-w-[94px] justify-start rounded-xl"
                title="Open saved script"
              >
                <FolderOpen size={15} />
                Open
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => openEditorDialog('save')}
                className="min-h-[38px] min-w-[94px] justify-start rounded-xl"
                title="Save current script"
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

            <ToolbarGroup className="flex-wrap">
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

            <ToolbarGroup className="min-w-0 flex-wrap sm:min-w-[330px]">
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

      <ScriptCompileArtifactModal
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
