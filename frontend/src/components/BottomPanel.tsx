import { useState } from 'react'
import EditorPanel from './EditorPanel'
import ResultsPanel from './ResultsPanel'
import ConsolePanel from './ConsolePanel'
import Button from './ui/Button'

export default function BottomPanel() {
  const [tab, setTab] = useState<'editor' | 'tester' | 'console'>('editor')

  const tabClass = (isActive: boolean) =>
    isActive
      ? 'bg-secondary text-foreground'
      : 'text-muted-foreground hover:text-foreground'

  return (
    <div className="h-full flex flex-col bg-background">
      <div className="flex items-center gap-2 border-b border-border px-3 py-2 text-xs">
        <Button
          onClick={() => setTab('editor')}
          className={tabClass(tab === 'editor')}
          size="xs"
          variant="ghost"
          type="button"
        >
          Pine Editor
        </Button>
        <Button
          onClick={() => setTab('tester')}
          className={tabClass(tab === 'tester')}
          size="xs"
          variant="ghost"
          type="button"
        >
          Strategy Tester
        </Button>
        <Button
          onClick={() => setTab('console')}
          className={tabClass(tab === 'console')}
          size="xs"
          variant="ghost"
          type="button"
        >
          Console
        </Button>
      </div>
      <div className="flex-1 min-h-0">
        {tab === 'editor' && <EditorPanel />}
        {tab === 'tester' && <ResultsPanel />}
        {tab === 'console' && <ConsolePanel />}
      </div>
    </div>
  )
}
