import { useState } from 'react'
import { runBacktest } from '../../lib/backtestRunner'
import GridOptimizer from '../GridOptimizer'

type OptimizerWorkspaceProps = {
  onOpenStudio?: () => void
  onOpenBots?: () => void
}

export default function OptimizerWorkspace({
  onOpenStudio,
  onOpenBots,
}: OptimizerWorkspaceProps) {
  const [resultsTarget, setResultsTarget] = useState<HTMLDivElement | null>(null)
  const [historyTarget, setHistoryTarget] = useState<HTMLDivElement | null>(null)

  return (
    <main className="flex-1 overflow-hidden px-4 pb-4">
      <div className="flex h-full flex-col gap-4 overflow-hidden xl:flex-row">
        <div className="shell-panel-soft flex h-full min-h-0 w-full flex-col overflow-hidden rounded-[28px] p-5 xl:w-[460px] xl:min-w-[420px]">
          <div ref={setHistoryTarget} className="min-h-0 flex-1" />
        </div>
        <div className="grid min-h-0 flex-1 gap-4">
          <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-hidden">
            <div className="shell-panel flex-shrink-0 overflow-hidden rounded-[28px]">
              <GridOptimizer
                embedded
                resultsPortal={resultsTarget}
                historyPortal={historyTarget}
                onOpenStudio={onOpenStudio}
                onCreateBot={onOpenBots}
                onSelectResult={(result) =>
                  runBacktest({
                    symbol: result.symbol,
                    timeframe: result.timeframe,
                    inputs: result.inputs,
                  })
                }
              />
            </div>
            <div ref={setResultsTarget} className="min-h-0 flex-1" />
          </div>
        </div>
      </div>
    </main>
  )
}
