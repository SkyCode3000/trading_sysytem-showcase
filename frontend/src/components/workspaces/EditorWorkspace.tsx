import { Suspense, lazy, useState, useRef, useCallback, useEffect } from 'react'
import { TerminalSquare } from 'lucide-react'
import { shallow } from 'zustand/shallow'
import { cn } from '../../lib/cn'
import { readUserSettings, updateUserSettings } from '../../lib/userSettings'
import { useAppStore } from '../../store/appStore'
import StrategyControlCard from '../StrategyControlCard'
import EditorWorkspaceToolbar from './EditorWorkspaceToolbar'

const ChartPanel = lazy(() => import('../ChartPanel'))
const ConsolePanel = lazy(() => import('../ConsolePanel'))
const EditorPanel = lazy(() => import('../EditorPanel'))
const StrategyReportPanel = lazy(() => import('../StrategyReportPanel'))
const StrategySettingsPanel = lazy(() => import('../StrategySettingsPanel'))

type ResizeHandleProps = {
  direction: 'row' | 'col'
  onMouseDown: () => void
  hidden?: boolean
}

const ResizeHandle = ({ direction, onMouseDown, hidden = false }: ResizeHandleProps) => (
  <div
    className={cn(
      hidden && 'pointer-events-none opacity-0',
      direction === 'row'
        ? 'h-4 w-full cursor-row-resize items-center justify-center'
        : 'flex h-full w-4 cursor-col-resize justify-center',
      'group flex flex-shrink-0 transition-opacity'
    )}
    onMouseDown={hidden ? undefined : onMouseDown}
  >
    <div
      className={cn(
        direction === 'row' ? 'h-[3px] w-20' : 'h-24 w-[3px]',
        'rounded-full bg-[hsl(var(--border))] transition-colors group-hover:bg-primary/80'
      )}
    />
  </div>
)

const PanelFallback = ({ label }: { label: string }) => (
  <div className="flex h-full items-center justify-center px-6 text-center">
    <div>
      <div className="text-sm font-medium text-foreground">{label}</div>
    </div>
  </div>
)

const getMaxBottomHeight = () => {
  if (typeof window === 'undefined') return 520
  return Math.max(360, window.innerHeight - 170)
}

const initialEditorWorkspaceSettings = readUserSettings().editorWorkspace

const clampEditorWidth = (value: number) => Math.max(520, Math.min(1200, value))
const clampSettingsWidth = (value: number) => Math.max(300, Math.min(420, value))
const clampBottomHeight = (value: number) => Math.max(240, Math.min(getMaxBottomHeight(), value))
const clampConsoleHeight = (value: number) => Math.max(132, Math.min(280, value))

type EditorWorkspaceProps = {
  onOpenLibrary?: () => void
  onOpenOptimizer?: () => void
  onOpenBots?: () => void
}

export default function EditorWorkspace({
  onOpenLibrary,
  onOpenOptimizer,
  onOpenBots,
}: EditorWorkspaceProps) {
  const MOBILE_INSPECTOR_BREAKPOINT = 1360
  const COMPACT_WORKSPACE_BREAKPOINT = 960
  const [editorWidth, setEditorWidth] = useState(() => {
    if (typeof initialEditorWorkspaceSettings?.editorWidth === 'number') {
      return clampEditorWidth(initialEditorWorkspaceSettings.editorWidth)
    }
    if (typeof window === 'undefined') return 640
    return clampEditorWidth(Math.max(600, Math.min(980, Math.round(window.innerWidth * 0.48))))
  })
  const [settingsWidth, setSettingsWidth] = useState(() =>
    typeof initialEditorWorkspaceSettings?.settingsWidth === 'number'
      ? clampSettingsWidth(initialEditorWorkspaceSettings.settingsWidth)
      : 420
  )
  const [bottomHeight, setBottomHeight] = useState(() => {
    if (typeof initialEditorWorkspaceSettings?.bottomHeight === 'number') {
      return clampBottomHeight(initialEditorWorkspaceSettings.bottomHeight)
    }
    if (typeof window === 'undefined') return 300
    const base = Math.round((window.innerHeight - 44) / 2.45)
    return clampBottomHeight(base)
  })
  const [consoleHeight, setConsoleHeight] = useState(() => {
    if (typeof initialEditorWorkspaceSettings?.consoleHeight === 'number') {
      return clampConsoleHeight(initialEditorWorkspaceSettings.consoleHeight)
    }
    if (typeof window === 'undefined') return 188
    return clampConsoleHeight(Math.round(window.innerHeight * 0.18))
  })
  const [isConsoleVisible, setIsConsoleVisible] = useState(
    () => initialEditorWorkspaceSettings?.isConsoleVisible ?? true
  )
  const [isInspectorCollapsedPreference, setIsInspectorCollapsedPreference] = useState(
    () => initialEditorWorkspaceSettings?.isInspectorCollapsed ?? false
  )
  const [isInspectorForcedCollapsed, setIsInspectorForcedCollapsed] = useState(false)
  const [isCompactWorkspace, setIsCompactWorkspace] = useState(() =>
    typeof window === 'undefined' ? false : window.innerWidth <= COMPACT_WORKSPACE_BREAKPOINT
  )
  const isDraggingEditor = useRef(false)
  const isDraggingSettings = useRef(false)
  const isDraggingBottom = useRef(false)
  const isDraggingConsole = useRef(false)
  const rafRef = useRef<number | null>(null)
  const pendingSizesRef = useRef<{
    editorWidth?: number
    settingsWidth?: number
    bottomHeight?: number
    consoleHeight?: number
  }>({})
  const { currentScript, logCount } = useAppStore(
    (state) => ({
      currentScript: state.currentScript,
      logCount: (state.compileLog?.length ?? 0) + (state.result?.runtimeLogs?.length ?? 0),
    }),
    shallow
  )
  const isInspectorCollapsed = isInspectorCollapsedPreference || isInspectorForcedCollapsed

  const scheduleSizeUpdate = useCallback((updates: Partial<typeof pendingSizesRef.current>) => {
    pendingSizesRef.current = { ...pendingSizesRef.current, ...updates }
    if (rafRef.current !== null) return
    rafRef.current = window.requestAnimationFrame(() => {
      const pending = pendingSizesRef.current
      pendingSizesRef.current = {}
      if (pending.editorWidth !== undefined) setEditorWidth(pending.editorWidth)
      if (pending.settingsWidth !== undefined) setSettingsWidth(pending.settingsWidth)
      if (pending.bottomHeight !== undefined) setBottomHeight(pending.bottomHeight)
      if (pending.consoleHeight !== undefined) setConsoleHeight(pending.consoleHeight)
      rafRef.current = null
    })
  }, [])

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current)
      }
    }
  }, [])

  useEffect(() => {
    if (typeof window === 'undefined') return

    const syncInspectorLayout = () => {
      const compact = window.innerWidth <= COMPACT_WORKSPACE_BREAKPOINT
      setIsCompactWorkspace(compact)
      setIsInspectorForcedCollapsed(compact || window.innerWidth <= MOBILE_INSPECTOR_BREAKPOINT)
      setEditorWidth((prev) => clampEditorWidth(prev))
      setSettingsWidth((prev) => clampSettingsWidth(prev))
      setBottomHeight((prev) => clampBottomHeight(prev))
      setConsoleHeight((prev) => clampConsoleHeight(prev))
    }

    syncInspectorLayout()
    window.addEventListener('resize', syncInspectorLayout)
    return () => window.removeEventListener('resize', syncInspectorLayout)
  }, [COMPACT_WORKSPACE_BREAKPOINT, MOBILE_INSPECTOR_BREAKPOINT])

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        !event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey ||
        event.key.toLowerCase() !== 's'
      ) {
        return
      }
      event.preventDefault()
      setIsInspectorCollapsedPreference((prev) => !prev)
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [])

  useEffect(() => {
    const timer = window.setTimeout(() => {
      updateUserSettings({
        editorWorkspace: {
          editorWidth,
          settingsWidth,
          bottomHeight,
          consoleHeight,
          isConsoleVisible,
          isInspectorCollapsed: isInspectorCollapsedPreference,
        },
      })
    }, 120)
    return () => window.clearTimeout(timer)
  }, [
    bottomHeight,
    consoleHeight,
    editorWidth,
    isConsoleVisible,
    isInspectorCollapsedPreference,
    settingsWidth,
  ])

  const handleMouseMove = useCallback(
    (e: MouseEvent) => {
      if (isDraggingEditor.current) {
        scheduleSizeUpdate({ editorWidth: clampEditorWidth(e.clientX - 16) })
      }
      if (isDraggingSettings.current) {
        scheduleSizeUpdate({
          settingsWidth: clampSettingsWidth(window.innerWidth - e.clientX - 16),
        })
      }
      if (isDraggingBottom.current) {
        const newHeight = window.innerHeight - e.clientY - 28
        scheduleSizeUpdate({
          bottomHeight: clampBottomHeight(newHeight),
        })
      }
      if (isDraggingConsole.current) {
        const columnTop = 44 + 16 + 64
        const availableHeight = window.innerHeight - bottomHeight - columnTop
        const desired = availableHeight - e.clientY + columnTop - 20
        scheduleSizeUpdate({
          consoleHeight: clampConsoleHeight(desired),
        })
      }
    },
    [bottomHeight, scheduleSizeUpdate]
  )

  const handleMouseUp = useCallback(() => {
    isDraggingEditor.current = false
    isDraggingSettings.current = false
    isDraggingBottom.current = false
    isDraggingConsole.current = false
    document.removeEventListener('mousemove', handleMouseMove)
    document.removeEventListener('mouseup', handleMouseUp)
    document.body.style.cursor = ''
    document.body.style.userSelect = ''
  }, [handleMouseMove])

  const startDrag = useCallback(
    (type: 'editor' | 'settings' | 'bottom') => {
      if (type === 'editor') isDraggingEditor.current = true
      if (type === 'settings') isDraggingSettings.current = true
      if (type === 'bottom') isDraggingBottom.current = true
      if (type === 'bottom') isDraggingConsole.current = false
      document.addEventListener('mousemove', handleMouseMove)
      document.addEventListener('mouseup', handleMouseUp)
      document.body.style.cursor = type === 'bottom' ? 'row-resize' : 'col-resize'
      document.body.style.userSelect = 'none'
    },
    [handleMouseMove, handleMouseUp]
  )

  const startConsoleDrag = useCallback(() => {
    isDraggingConsole.current = true
    document.addEventListener('mousemove', handleMouseMove)
    document.addEventListener('mouseup', handleMouseUp)
    document.body.style.cursor = 'row-resize'
    document.body.style.userSelect = 'none'
  }, [handleMouseMove, handleMouseUp])

  return (
    <main className={cn('flex-1 px-3 pb-3 sm:px-4 sm:pb-4', isCompactWorkspace ? 'overflow-y-auto' : 'overflow-hidden')}>
      <div className={cn('flex flex-col', isCompactWorkspace ? 'min-h-full gap-3 overflow-visible' : 'h-full overflow-hidden')}>
        <StrategyControlCard
          scriptId={currentScript?.id ?? null}
          scriptName={currentScript?.name ?? null}
          context="studio"
          onOpenLab={onOpenOptimizer}
          onOpenBots={onOpenBots}
        />

        <EditorWorkspaceToolbar
          isInspectorCollapsed={isInspectorCollapsed}
          onToggleInspector={() => setIsInspectorCollapsedPreference((prev) => !prev)}
        />

        <div className={cn('flex min-h-0 flex-1 overflow-hidden', isCompactWorkspace && 'min-h-0 flex-col gap-3 overflow-visible')}>
          <div
            style={isCompactWorkspace ? undefined : { width: editorWidth }}
            className={cn(
              'flex min-w-0 flex-col overflow-hidden',
              isCompactWorkspace ? 'min-h-[420px] w-full flex-none' : 'flex-shrink-0'
            )}
          >
            <div className="shell-panel min-h-0 flex-1 overflow-hidden rounded-lg">
              <Suspense fallback={<PanelFallback label="Editor" />}>
                <EditorPanel onOpenLibrary={onOpenLibrary} />
              </Suspense>
            </div>

            {isConsoleVisible ? (
              <>
                <ResizeHandle direction="row" onMouseDown={startConsoleDrag} />
                <div
                  style={{ height: consoleHeight }}
                  className="shell-panel flex-shrink-0 overflow-hidden rounded-lg"
                >
                  <Suspense fallback={<PanelFallback label="Pine Console" />}>
                    <ConsolePanel embedded onHide={() => setIsConsoleVisible(false)} />
                  </Suspense>
                </div>
              </>
            ) : (
              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => setIsConsoleVisible(true)}
                  className="shell-panel-soft flex w-full items-center justify-between rounded-lg px-3 py-2 text-left transition hover:border-primary/25 hover:bg-[hsl(var(--surface-soft)/0.9)]"
                  title="Show Pine console below editor"
                >
                  <span className="flex items-center gap-2 text-sm font-medium text-foreground">
                    <TerminalSquare size={14} />
                    Show Pine Console
                  </span>
                  <span className="rounded-full border border-border/70 bg-background/60 px-2.5 py-1 text-[11px] text-muted-foreground">
                    {logCount} entries
                  </span>
                </button>
              </div>
            )}
          </div>

          <ResizeHandle
            direction="col"
            onMouseDown={() => startDrag('editor')}
            hidden={isCompactWorkspace}
          />

          <div className={cn('shell-panel flex min-w-0 overflow-hidden rounded-lg', isCompactWorkspace ? 'min-h-[360px] flex-none' : 'flex-1')}>
            <Suspense fallback={<PanelFallback label="Chart" />}>
              <ChartPanel showToolbar />
            </Suspense>
          </div>

          <ResizeHandle
            direction="col"
            onMouseDown={() => startDrag('settings')}
            hidden={isInspectorCollapsed || isCompactWorkspace}
          />

          {!isInspectorCollapsed && (
            <div
              style={{ width: settingsWidth }}
              className="shell-panel flex-shrink-0 overflow-hidden rounded-lg"
            >
              <Suspense fallback={<PanelFallback label="Settings" />}>
                <StrategySettingsPanel />
              </Suspense>
            </div>
          )}
        </div>

        <ResizeHandle
          direction="row"
          onMouseDown={() => startDrag('bottom')}
          hidden={isCompactWorkspace}
        />

        <div
          style={isCompactWorkspace ? undefined : { height: bottomHeight }}
          className={cn(
            'shell-panel flex-shrink-0 overflow-hidden rounded-lg',
            isCompactWorkspace && 'min-h-[360px]'
          )}
        >
        <Suspense fallback={<PanelFallback label="Script Report" />}>
            <StrategyReportPanel />
          </Suspense>
        </div>
      </div>
    </main>
  )
}
