import { useState } from 'react'
import GridOptimizer from '../GridOptimizer'

type ScanWorkspaceProps = {
  scriptId?: string | null
  onSelectScript?: (scriptId: string) => void
  onOpenStudio?: (scriptId?: string | null) => void
  onOpenBots?: () => void
}

export default function ScanWorkspace({
  scriptId,
  onSelectScript,
  onOpenStudio,
  onOpenBots,
}: ScanWorkspaceProps) {
  const [resultsTarget, setResultsTarget] = useState<HTMLDivElement | null>(null)
  const [historyTarget, setHistoryTarget] = useState<HTMLDivElement | null>(null)

  return (
    <main className="flex-1 overflow-hidden px-4 pb-4">
      <div className="flex h-full flex-col gap-4 overflow-hidden xl:flex-row">
        <div className="shell-panel flex h-full min-h-0 w-full flex-col overflow-hidden rounded-lg p-4 xl:w-[460px] xl:min-w-[420px]">
          <div ref={setHistoryTarget} className="flex min-h-0 flex-1 flex-col overflow-hidden" />
        </div>
        <div className="shell-panel flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg">
          <div ref={setResultsTarget} className="flex min-h-0 flex-1 flex-col overflow-hidden" />
        </div>
        <div className="hidden">
          <GridOptimizer
            embedded
            initialScriptId={scriptId}
            onSelectedScriptChange={onSelectScript}
            resultsPortal={resultsTarget}
            historyPortal={historyTarget}
            onOpenStudio={onOpenStudio}
            onCreateBot={onOpenBots}
          />
        </div>
      </div>
    </main>
  )
}
