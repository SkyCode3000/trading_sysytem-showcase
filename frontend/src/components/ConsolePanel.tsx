import { useMemo, useRef, useEffect } from 'react'
import { useAppStore } from '../store/appStore'
import { shallow } from 'zustand/shallow'

export default function ConsolePanel() {
  const { compileLog } = useAppStore(
    (state) => ({
      compileLog: state.compileLog,
    }),
    shallow
  )
  const scrollRef = useRef<HTMLDivElement>(null)

  const entries = useMemo(() => {
    const logs: { time: string; message: string; type: 'compile' | 'runtime' }[] = []
    const compileEntries = compileLog || []
    compileEntries.forEach((e) => {
      const now = new Date()
      const time = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')}`
      logs.push({ time, message: `${e.level.toUpperCase()}: ${e.message}`, type: 'compile' })
    })
    return logs
  }, [compileLog])

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight
    }
  }, [entries])

  return (
    <div className="h-full flex flex-col bg-[#0D0E12]">
      {/* Header */}
      <div className="px-3 py-1.5 border-b border-[#1E222D] bg-[#131722]">
        <span className="text-[11px] text-[#787B86]">Pine Logs</span>
      </div>
      <div className="flex-1 min-h-0 overflow-auto font-mono text-[11px]" ref={scrollRef}>
        {entries.length === 0 ? (
          <div className="p-3 text-[#4E5258]">No output</div>
        ) : (
          <div className="p-2 space-y-px">
            {entries.map((entry, idx) => (
              <div key={idx} className="flex gap-2 text-[#B2B5BE] leading-5">
                <span className="text-[#4E5258] flex-shrink-0">{entry.time}</span>
                <span>{entry.message}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
