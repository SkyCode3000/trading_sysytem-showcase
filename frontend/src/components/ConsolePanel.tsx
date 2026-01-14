import { useMemo, useState } from 'react'
import { useAppStore } from '../store/appStore'

const LEVEL_STYLE: Record<string, string> = {
  error: 'text-red-400',
  warn: 'text-yellow-400',
  hint: 'text-blue-300',
  info: 'text-emerald-300',
}

export default function ConsolePanel() {
  const { compileLog, result } = useAppStore()
  const [tab, setTab] = useState<'compile' | 'runtime'>('compile')

  const compileEntries = useMemo(() => compileLog || [], [compileLog])
  const runtimeEntries = useMemo(() => result?.runtimeLogs || [], [result])

  const entries = tab === 'compile' ? compileEntries : runtimeEntries

  return (
    <div className="h-full flex flex-col">
      <div className="flex items-center gap-2 border-b border-border px-3 py-2 text-xs">
        <button
          onClick={() => setTab('compile')}
          className={`px-2 py-1 rounded ${tab === 'compile' ? 'bg-secondary text-foreground' : 'text-muted-foreground'}`}
        >
          Compile ({compileEntries.length})
        </button>
        <button
          onClick={() => setTab('runtime')}
          className={`px-2 py-1 rounded ${tab === 'runtime' ? 'bg-secondary text-foreground' : 'text-muted-foreground'}`}
        >
          Runtime ({runtimeEntries.length})
        </button>
      </div>
      <div className="flex-1 overflow-auto px-3 py-2 font-mono text-xs">
        {entries.length === 0 ? (
          <div className="text-muted-foreground">No log entries</div>
        ) : (
          <div className="space-y-1">
            {tab === 'compile'
              ? compileEntries.map((entry, idx) => (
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
                ))
              : runtimeEntries.map((line, idx) => (
                  <div key={`${idx}-${line}`} className="text-foreground">
                    {line}
                  </div>
                ))}
          </div>
        )}
      </div>
    </div>
  )
}
