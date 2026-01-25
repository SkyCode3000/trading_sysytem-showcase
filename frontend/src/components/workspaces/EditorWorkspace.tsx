import { useState, useRef, useCallback, useEffect } from 'react'
import ChartPanel from '../ChartPanel'
import EditorPanel from '../EditorPanel'
import StrategyReportPanel from '../StrategyReportPanel'
import ConsolePanel from '../ConsolePanel'
import StrategySettingsPanel from '../StrategySettingsPanel'
import { cn } from '../../lib/cn'

type ResizeHandleProps = {
  direction: 'row' | 'col'
  onMouseDown: () => void
}

const ResizeHandle = ({ direction, onMouseDown }: ResizeHandleProps) => (
  <div
    className={cn(
      direction === 'row' ? 'h-[3px] cursor-row-resize' : 'w-[3px] cursor-col-resize',
      'bg-[hsl(var(--panel-border))] hover:bg-primary flex-shrink-0'
    )}
    onMouseDown={onMouseDown}
  />
)

export default function EditorWorkspace() {
  const [editorWidth, setEditorWidth] = useState(420)
  const [settingsWidth, setSettingsWidth] = useState(380)
  const [bottomHeight, setBottomHeight] = useState(() => {
    if (typeof window === 'undefined') return 320
    const base = Math.round((window.innerHeight - 44) / 3)
    return Math.max(240, Math.min(600, base))
  })
  const [consoleHeight, setConsoleHeight] = useState(160)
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

  const handleMouseMove = useCallback((e: MouseEvent) => {
    if (isDraggingEditor.current) {
      scheduleSizeUpdate({ editorWidth: Math.max(300, Math.min(600, e.clientX)) })
    }
    if (isDraggingSettings.current) {
      const editorPanel = document.getElementById('editor-panel')
      if (editorPanel) {
        const editorRight = editorPanel.getBoundingClientRect().right + 3
        scheduleSizeUpdate({
          settingsWidth: Math.max(280, Math.min(450, e.clientX - editorRight)),
        })
      }
    }
    if (isDraggingBottom.current) {
      const newHeight = window.innerHeight - e.clientY - 44
      scheduleSizeUpdate({ bottomHeight: Math.max(240, Math.min(600, newHeight)) })
    }
    if (isDraggingConsole.current) {
      const editorPanel = document.getElementById('editor-panel')
      if (editorPanel) {
        const newHeight = editorPanel.getBoundingClientRect().bottom - e.clientY
        scheduleSizeUpdate({ consoleHeight: Math.max(100, Math.min(300, newHeight)) })
      }
    }
  }, [scheduleSizeUpdate])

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

  const startDrag = useCallback((type: 'editor' | 'settings' | 'bottom' | 'console') => {
    if (type === 'editor') isDraggingEditor.current = true
    if (type === 'settings') isDraggingSettings.current = true
    if (type === 'bottom') isDraggingBottom.current = true
    if (type === 'console') isDraggingConsole.current = true
    document.addEventListener('mousemove', handleMouseMove)
    document.addEventListener('mouseup', handleMouseUp)
    document.body.style.cursor = type === 'bottom' || type === 'console' ? 'row-resize' : 'col-resize'
    document.body.style.userSelect = 'none'
  }, [handleMouseMove, handleMouseUp])

  return (
    <main className="flex-1 flex overflow-hidden bg-[hsl(var(--chart-bg))]">
      {/* Left: Editor + Console */}
      <div 
        id="editor-panel"
        style={{ width: editorWidth }} 
        className="flex-shrink-0 flex flex-col bg-[hsl(var(--panel-bg))]"
      >
        {/* Pine Editor */}
        <div className="flex-1 min-h-0 overflow-hidden">
          <EditorPanel />
        </div>
        
        <ResizeHandle direction="row" onMouseDown={() => startDrag('console')} />
        
        {/* Console at bottom of editor panel */}
        <div style={{ height: consoleHeight }} className="flex-shrink-0 bg-[hsl(var(--panel-bg))]">
          <ConsolePanel />
        </div>
      </div>

      <ResizeHandle direction="col" onMouseDown={() => startDrag('editor')} />

      {/* Center: Strategy Settings Panel */}
      <div
        style={{ width: settingsWidth }}
        className="flex-shrink-0 bg-[hsl(var(--panel-bg))] border-r border-[hsl(var(--panel-border))]"
      >
        <StrategySettingsPanel />
      </div>

      <ResizeHandle direction="col" onMouseDown={() => startDrag('settings')} />

      {/* Right: Chart area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Chart */}
        <div className="flex-1 min-h-0 bg-[hsl(var(--chart-bg))]">
          <ChartPanel showToolbar />
        </div>
        
        <ResizeHandle direction="row" onMouseDown={() => startDrag('bottom')} />
        
        {/* Bottom: Strategy Report */}
        <div style={{ height: bottomHeight }} className="flex-shrink-0 bg-[hsl(var(--panel-bg))]">
          <StrategyReportPanel />
        </div>
      </div>
    </main>
  )
}
