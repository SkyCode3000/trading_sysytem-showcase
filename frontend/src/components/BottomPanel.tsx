import { useState } from 'react'
import EditorPanel from './EditorPanel'
import ResultsPanel from './ResultsPanel'
import ConsolePanel from './ConsolePanel'

export default function BottomPanel() {
  const [tab, setTab] = useState<'editor' | 'tester' | 'console'>('editor')

  return (
    <div className="h-full flex flex-col bg-background">
      <div className="flex items-center gap-2 border-b border-border px-3 py-2 text-xs">
        <button
          onClick={() => setTab('editor')}
          className={`px-2 py-1 rounded ${tab === 'editor' ? 'bg-secondary text-foreground' : 'text-muted-foreground'}`}
          type="button"
        >
          Pine Editor
        </button>
        <button
          onClick={() => setTab('tester')}
          className={`px-2 py-1 rounded ${tab === 'tester' ? 'bg-secondary text-foreground' : 'text-muted-foreground'}`}
          type="button"
        >
          Strategy Tester
        </button>
        <button
          onClick={() => setTab('console')}
          className={`px-2 py-1 rounded ${tab === 'console' ? 'bg-secondary text-foreground' : 'text-muted-foreground'}`}
          type="button"
        >
          Console
        </button>
      </div>
      <div className="flex-1 min-h-0">
        {tab === 'editor' && <EditorPanel />}
        {tab === 'tester' && <ResultsPanel />}
        {tab === 'console' && <ConsolePanel />}
      </div>
    </div>
  )
}
