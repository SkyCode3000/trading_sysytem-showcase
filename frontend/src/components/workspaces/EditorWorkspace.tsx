import { useState, useRef, useCallback } from 'react'
import ChartPanel from '../ChartPanel'
import EditorPanel from '../EditorPanel'
import StrategyReportPanel from '../StrategyReportPanel'
import ConsolePanel from '../ConsolePanel'

export default function EditorWorkspace() {
  const [rightPanelWidth, setRightPanelWidth] = useState(380)
  const [bottomHeight, setBottomHeight] = useState(240)
  const [consoleHeight, setConsoleHeight] = useState(200)
  const isDraggingRight = useRef(false)
  const isDraggingBottom = useRef(false)
  const isDraggingConsole = useRef(false)

  const handleMouseMove = useCallback((e: MouseEvent) => {
    if (isDraggingRight.current) {
      const newWidth = window.innerWidth - e.clientX
      setRightPanelWidth(Math.max(300, Math.min(600, newWidth)))
    }
    if (isDraggingBottom.current) {
      const newHeight = window.innerHeight - e.clientY - 44
      setBottomHeight(Math.max(120, Math.min(400, newHeight)))
    }
    if (isDraggingConsole.current) {
      const rect = document.getElementById('right-panel')?.getBoundingClientRect()
      if (rect) {
        const newHeight = rect.bottom - e.clientY
        setConsoleHeight(Math.max(100, Math.min(400, newHeight)))
      }
    }
  }, [])

  const handleMouseUp = useCallback(() => {
    isDraggingRight.current = false
    isDraggingBottom.current = false
    isDraggingConsole.current = false
    document.removeEventListener('mousemove', handleMouseMove)
    document.removeEventListener('mouseup', handleMouseUp)
    document.body.style.cursor = ''
    document.body.style.userSelect = ''
  }, [handleMouseMove])

  const startDrag = useCallback((type: 'right' | 'bottom' | 'console') => {
    if (type === 'right') isDraggingRight.current = true
    if (type === 'bottom') isDraggingBottom.current = true
    if (type === 'console') isDraggingConsole.current = true
    document.addEventListener('mousemove', handleMouseMove)
    document.addEventListener('mouseup', handleMouseUp)
    document.body.style.cursor = type === 'right' ? 'col-resize' : 'row-resize'
    document.body.style.userSelect = 'none'
  }, [handleMouseMove, handleMouseUp])

  return (
    <main className="flex-1 flex overflow-hidden bg-[#0A0B0D]">
      {/* Left: Chart area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Chart */}
        <div className="flex-1 min-h-0 bg-[#0A0B0D]">
          <ChartPanel />
        </div>
        
        {/* Resize handle for bottom panel */}
        <div
          className="h-[3px] bg-[#1E222D] hover:bg-[#2962FF] cursor-row-resize flex-shrink-0"
          onMouseDown={() => startDrag('bottom')}
        />
        
        {/* Bottom: Strategy Report (spans full width under chart) */}
        <div style={{ height: bottomHeight }} className="flex-shrink-0 bg-[#131722]">
          <StrategyReportPanel />
        </div>
      </div>

      {/* Resize handle for right panel */}
      <div
        className="w-[3px] bg-[#1E222D] hover:bg-[#2962FF] cursor-col-resize flex-shrink-0"
        onMouseDown={() => startDrag('right')}
      />

      {/* Right: Editor + Console */}
      <div 
        id="right-panel"
        style={{ width: rightPanelWidth }} 
        className="flex-shrink-0 flex flex-col bg-[#131722]"
      >
        {/* Pine Editor */}
        <div className="flex-1 min-h-0 overflow-hidden">
          <EditorPanel />
        </div>
        
        {/* Resize handle for console */}
        <div
          className="h-[3px] bg-[#1E222D] hover:bg-[#2962FF] cursor-row-resize flex-shrink-0"
          onMouseDown={() => startDrag('console')}
        />
        
        {/* Console at bottom of right panel */}
        <div style={{ height: consoleHeight }} className="flex-shrink-0 bg-[#131722]">
          <ConsolePanel />
        </div>
      </div>
    </main>
  )
}
