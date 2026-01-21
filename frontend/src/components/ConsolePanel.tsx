import { useMemo, useState, useRef, useCallback, useEffect } from 'react'
import { useAppStore } from '../store/appStore'
import { shallow } from 'zustand/shallow'

const LEVEL_STYLE: Record<string, string> = {
  error: 'text-red-400',
  warn: 'text-yellow-400',
  hint: 'text-blue-300',
  info: 'text-emerald-300',
}

const ROW_HEIGHT = 20

interface VirtualListProps {
  items: string[]
  rowHeight: number
}

function VirtualList({ items, rowHeight }: VirtualListProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [scrollTop, setScrollTop] = useState(0)
  const [containerHeight, setContainerHeight] = useState(0)

  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    const observer = new ResizeObserver((entries) => {
      const entry = entries[0]
      if (entry) setContainerHeight(entry.contentRect.height)
    })
    observer.observe(container)
    return () => observer.disconnect()
  }, [])

  const handleScroll = useCallback((e: React.UIEvent<HTMLDivElement>) => {
    setScrollTop(e.currentTarget.scrollTop)
  }, [])

  const totalHeight = items.length * rowHeight
  const overscan = 5
  const startIndex = Math.max(0, Math.floor(scrollTop / rowHeight) - overscan)
  const visibleCount = Math.ceil(containerHeight / rowHeight) + overscan * 2
  const endIndex = Math.min(items.length, startIndex + visibleCount)

  const visibleItems = useMemo(() => {
    return items.slice(startIndex, endIndex).map((item, i) => ({
      item,
      index: startIndex + i,
    }))
  }, [items, startIndex, endIndex])

  return (
    <div
      ref={containerRef}
      className="h-full overflow-auto"
      onScroll={handleScroll}
    >
      <div style={{ height: totalHeight, position: 'relative' }}>
        {visibleItems.map(({ item, index }) => (
          <div
            key={index}
            className="text-foreground absolute left-0 right-0 px-3 truncate"
            style={{
              height: rowHeight,
              top: index * rowHeight,
              lineHeight: `${rowHeight}px`,
            }}
          >
            {item}
          </div>
        ))}
      </div>
    </div>
  )
}

export default function ConsolePanel() {
  const { compileLog, result } = useAppStore(
    (state) => ({
      compileLog: state.compileLog,
      result: state.result,
    }),
    shallow
  )
  const [tab, setTab] = useState<'compile' | 'runtime'>('compile')

  const compileEntries = useMemo(() => compileLog || [], [compileLog])
  const runtimeEntries = useMemo(() => result?.runtimeLogs || [], [result])

  return (
    <div className="h-full flex flex-col">
      <div className="flex items-center gap-2 border-b border-border px-3 py-2 text-xs">
        <button
          onClick={() => setTab('compile')}
          className={`px-2 py-1 rounded ${tab === 'compile' ? 'bg-secondary text-foreground' : 'text-muted-foreground'}`}
          type="button"
        >
          Compile ({compileEntries.length})
        </button>
        <button
          onClick={() => setTab('runtime')}
          className={`px-2 py-1 rounded ${tab === 'runtime' ? 'bg-secondary text-foreground' : 'text-muted-foreground'}`}
          type="button"
        >
          Runtime ({runtimeEntries.length})
        </button>
      </div>
      <div className="flex-1 min-h-0 font-mono text-xs">
        {tab === 'compile' ? (
          <div className="h-full overflow-auto px-3 py-2">
            {compileEntries.length === 0 ? (
              <div className="text-muted-foreground">No compile logs</div>
            ) : (
              <div className="space-y-1">
                {compileEntries.map((entry, idx) => (
                  <div key={`${entry.level}-${idx}`} className="flex gap-2">
                    <span className={`w-12 uppercase ${LEVEL_STYLE[entry.level] || 'text-muted-foreground'}`}>
                      {entry.level}
                    </span>
                    <span className="flex-1 text-foreground">
                      {entry.message}
                      {entry.line != null && entry.col != null
                        ? ` (line ${entry.line}, col ${entry.col})`
                        : ''}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : runtimeEntries.length === 0 ? (
          <div className="h-full flex items-center justify-center text-muted-foreground">
            No runtime logs
          </div>
        ) : (
          <VirtualList items={runtimeEntries} rowHeight={ROW_HEIGHT} />
        )}
      </div>
    </div>
  )
}
