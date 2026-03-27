import {
  FileText,
  FolderOpen,
  History,
  Save,
  Settings2,
  TerminalSquare,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react'
import { Suspense, lazy, useState, useRef, useCallback, useEffect } from 'react'
import { shallow } from 'zustand/shallow'
import { cn } from '../../lib/cn'
import Button from '../ui/Button'
import { useAppStore } from '../../store/appStore'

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

export default function EditorWorkspace() {
  const MOBILE_INSPECTOR_BREAKPOINT = 1360
  const MOBILE_INSPECTOR_RESTORE_BREAKPOINT = 1480
  const [editorWidth, setEditorWidth] = useState(() => {
    if (typeof window === 'undefined') return 640
    return Math.max(600, Math.min(980, Math.round(window.innerWidth * 0.48)))
  })
  const [settingsWidth, setSettingsWidth] = useState(360)
  const [bottomHeight, setBottomHeight] = useState(() => {
    if (typeof window === 'undefined') return 300
    const base = Math.round((window.innerHeight - 44) / 3.2)
    return Math.max(220, Math.min(420, base))
  })
  const [dockTab, setDockTab] = useState<'report' | 'console'>('report')
  const [isInspectorCollapsed, setIsInspectorCollapsed] = useState(false)
  const { openEditorDialog } = useAppStore(
    (state) => ({
      openEditorDialog: state.openEditorDialog,
    }),
    shallow
  )
  const isDraggingEditor = useRef(false)
  const isDraggingSettings = useRef(false)
  const isDraggingBottom = useRef(false)
  const autoCollapsedInspectorRef = useRef(false)
  const rafRef = useRef<number | null>(null)
  const pendingSizesRef = useRef<{
    editorWidth?: number
    settingsWidth?: number
    bottomHeight?: number
  }>({})

  const scheduleSizeUpdate = useCallback((updates: Partial<typeof pendingSizesRef.current>) => {
    pendingSizesRef.current = { ...pendingSizesRef.current, ...updates }
    if (rafRef.current !== null) return
    rafRef.current = window.requestAnimationFrame(() => {
      const pending = pendingSizesRef.current
      pendingSizesRef.current = {}
      if (pending.editorWidth !== undefined) setEditorWidth(pending.editorWidth)
      if (pending.settingsWidth !== undefined) setSettingsWidth(pending.settingsWidth)
      if (pending.bottomHeight !== undefined) setBottomHeight(pending.bottomHeight)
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
      const width = window.innerWidth
      if (width <= MOBILE_INSPECTOR_BREAKPOINT && !isInspectorCollapsed) {
        autoCollapsedInspectorRef.current = true
        setIsInspectorCollapsed(true)
      } else if (
        width >= MOBILE_INSPECTOR_RESTORE_BREAKPOINT &&
        autoCollapsedInspectorRef.current
      ) {
        autoCollapsedInspectorRef.current = false
        setIsInspectorCollapsed(false)
      }
    }

    syncInspectorLayout()
    window.addEventListener('resize', syncInspectorLayout)
    return () => window.removeEventListener('resize', syncInspectorLayout)
  }, [isInspectorCollapsed])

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
      autoCollapsedInspectorRef.current = false
      setIsInspectorCollapsed((prev) => !prev)
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [])

  const handleMouseMove = useCallback(
    (e: MouseEvent) => {
      if (isDraggingEditor.current) {
        scheduleSizeUpdate({ editorWidth: Math.max(520, Math.min(1200, e.clientX - 16)) })
      }
      if (isDraggingSettings.current) {
        scheduleSizeUpdate({
          settingsWidth: Math.max(300, Math.min(420, window.innerWidth - e.clientX - 16)),
        })
      }
      if (isDraggingBottom.current) {
        const newHeight = window.innerHeight - e.clientY - 28
        scheduleSizeUpdate({ bottomHeight: Math.max(220, Math.min(460, newHeight)) })
      }
    },
    [scheduleSizeUpdate]
  )

  const handleMouseUp = useCallback(() => {
    isDraggingEditor.current = false
    isDraggingSettings.current = false
    isDraggingBottom.current = false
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
      document.addEventListener('mousemove', handleMouseMove)
      document.addEventListener('mouseup', handleMouseUp)
      document.body.style.cursor = type === 'bottom' ? 'row-resize' : 'col-resize'
      document.body.style.userSelect = 'none'
    },
    [handleMouseMove, handleMouseUp]
  )

  return (
    <main className="flex-1 overflow-hidden px-4 pb-4">
      <div className="flex h-full flex-col overflow-hidden">
        <div className="mb-3 px-1">
          <div className="shell-panel-soft flex flex-wrap items-center justify-between gap-3 rounded-[24px] px-4 py-3">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => openEditorDialog('load')}
                className="min-w-[96px] justify-start"
              >
                <FolderOpen size={15} />
                Open
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => openEditorDialog('save')}
                className="min-w-[96px] justify-start"
              >
                <Save size={15} />
                Save
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => openEditorDialog('history')}
                className="min-w-[96px] justify-start"
              >
                <History size={15} />
                History
              </Button>
              <div className="ml-1 hidden h-6 w-px bg-border/80 md:block" />
             
            </div>

            <button
              type="button"
              onClick={() => {
                autoCollapsedInspectorRef.current = false
                setIsInspectorCollapsed((prev) => !prev)
              }}
              className="inline-flex items-center gap-2 rounded-xl border border-border/80 bg-[hsl(var(--surface-soft)/0.72)] px-3 py-2 text-xs font-medium text-foreground transition hover:border-primary/25 hover:bg-[hsl(var(--surface-soft)/0.9)]"
              title="Toggle strategy inspector (Alt+S)"
            >
              <Settings2 size={14} />
              <span>{isInspectorCollapsed ? 'Show inspector' : 'Hide inspector'}</span>
              {isInspectorCollapsed ? <ChevronLeft size={14} /> : <ChevronRight size={14} />}
            </button>
          </div>
        </div>

        <div className="flex min-h-0 flex-1 overflow-hidden">
          <div style={{ width: editorWidth }} className="shell-panel flex flex-col flex-shrink-0 overflow-hidden rounded-[28px]">
            <Suspense fallback={<PanelFallback label="Editor" />}>
              <EditorPanel />
            </Suspense>
          </div>

          <ResizeHandle direction="col" onMouseDown={() => startDrag('editor')} />

          <div className="shell-panel flex min-w-0 flex-1 overflow-hidden rounded-[28px]">
            <Suspense fallback={<PanelFallback label="Chart" />}>
              <ChartPanel showToolbar />
            </Suspense>
          </div>

          <ResizeHandle
            direction="col"
            onMouseDown={() => startDrag('settings')}
            hidden={isInspectorCollapsed}
          />

          {!isInspectorCollapsed && (
            <div
              style={{ width: settingsWidth }}
              className="shell-panel flex-shrink-0 overflow-hidden rounded-[28px]"
            >
              <Suspense fallback={<PanelFallback label="Settings" />}>
                <StrategySettingsPanel />
              </Suspense>
            </div>
          )}
        </div>

        <ResizeHandle direction="row" onMouseDown={() => startDrag('bottom')} />

        <div style={{ height: bottomHeight }} className="shell-panel flex-shrink-0 overflow-hidden rounded-[28px]">
          <div className="flex items-center justify-between border-b border-border/70 bg-[linear-gradient(180deg,hsl(var(--surface-soft)/0.72),transparent)] px-4 py-3">
            <div className="text-sm font-medium text-foreground">Dock</div>
            <div className="flex items-center gap-2 rounded-2xl border border-border/80 bg-[hsl(var(--surface-soft)/0.7)] p-1">
              <button
                type="button"
                onClick={() => setDockTab('report')}
                className={`inline-flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium transition-all ${
                  dockTab === 'report'
                    ? 'bg-[linear-gradient(135deg,hsl(var(--primary)),hsl(var(--tv-blue)))] text-primary-foreground'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                <FileText size={14} />
                <span>Report</span>
              </button>
              <button
                type="button"
                onClick={() => setDockTab('console')}
                className={`inline-flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium transition-all ${
                  dockTab === 'console'
                    ? 'bg-[linear-gradient(135deg,hsl(var(--primary)),hsl(var(--tv-blue)))] text-primary-foreground'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                <TerminalSquare size={14} />
                <span>Console</span>
              </button>
            </div>
          </div>
          <div className="h-[calc(100%-82px)] min-h-0">
            <Suspense
              fallback={
                <PanelFallback
                  label={dockTab === 'report' ? 'Report' : 'Console'}
                />
              }
            >
              {dockTab === 'report' ? <StrategyReportPanel /> : <ConsolePanel />}
            </Suspense>
          </div>
        </div>
      </div>
    </main>
  )
}
