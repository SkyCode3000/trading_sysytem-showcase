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
  const [detailTarget, setDetailTarget] = useState<HTMLDivElement | null>(null)

  return (
    <main className="flex-1 overflow-hidden px-4 pb-4">


      <div className="flex h-full flex-col gap-4 overflow-hidden lg:flex-row">
        <div className="shell-panel h-full w-full overflow-hidden rounded-[28px] lg:w-[520px] lg:min-w-[420px]">
          <GridOptimizer
            embedded
            resultsPortal={resultsTarget}
            historyPortal={historyTarget}
            detailPortal={detailTarget}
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
        <div className="grid min-h-0 flex-1 gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
            <div className="flex min-h-0 flex-1 flex-col gap-3">
             <div ref={setResultsTarget} className="min-h-0 flex-1" />
            </div>
          <div className="flex min-h-0 flex-col gap-4">
            <div className="shell-panel-soft flex min-h-0 flex-[1.1] flex-col overflow-hidden rounded-[28px] p-5">
              <div ref={setDetailTarget} className="min-h-0 flex-1" />
            </div>

            <div className="shell-panel-soft flex min-h-0 flex-1 flex-col overflow-hidden rounded-[28px] p-5">
             
              <div className="flex min-h-0 flex-1 flex-col gap-3">
                <div>
                  <div className="text-sm font-semibold text-foreground">History</div>
             
                </div>
                <div ref={setHistoryTarget} className="min-h-0 flex-1" />
              </div>
            </div>
          </div>
        </div>
      </div>
    </main>
  )
}
