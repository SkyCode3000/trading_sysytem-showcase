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
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3 px-1">
        <div>
          <div className="section-kicker">Optimization workflow</div>
          <div className="mt-1 text-sm text-muted-foreground">
            Configure the search on the left, compare results in the center and inspect run history on the right.
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <span className="surface-chip"><strong>Setup</strong> controlled</span>
          <span className="surface-chip"><strong>Results</strong> comparable</span>
          <span className="surface-chip"><strong>History</strong> traceable</span>
        </div>
      </div>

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
          <div className="shell-panel-soft surface-grid flex min-h-0 flex-col overflow-hidden rounded-[28px] p-5">
            <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
              <div>
                <div className="section-kicker">Result explorer</div>
                <h2 className="mt-1 text-2xl font-semibold text-foreground">Best parameter configurations</h2>
                <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
                  Review top-performing combinations, compare outcomes and send selected presets back into backtesting.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <span className="surface-chip"><strong>Leaderboard</strong> focus</span>
                <span className="surface-chip"><strong>Replay</strong> one click</span>
              </div>
            </div>
            <div className="flex min-h-0 flex-1 flex-col gap-3">
              <div>
                <div className="text-sm font-semibold text-foreground">Leaderboard</div>
                <div className="text-xs text-muted-foreground">Best configurations by performance criteria.</div>
              </div>
              <div ref={setResultsTarget} className="min-h-0 flex-1" />
            </div>
          </div>

          <div className="flex min-h-0 flex-col gap-4">
            <div className="shell-panel-soft flex min-h-0 flex-[1.1] flex-col overflow-hidden rounded-[28px] p-5">
              <div className="mb-4">
                <div className="section-kicker">Result detail</div>
                <h3 className="mt-1 text-xl font-semibold text-foreground">Selected configuration</h3>
                <p className="mt-2 text-sm text-muted-foreground">
                  Review the active result before sending it back into backtesting or bot setup.
                </p>
              </div>
              <div ref={setDetailTarget} className="min-h-0 flex-1" />
            </div>

            <div className="shell-panel-soft flex min-h-0 flex-1 flex-col overflow-hidden rounded-[28px] p-5">
              <div className="mb-4">
                <div className="section-kicker">Run detail</div>
                <h3 className="mt-1 text-xl font-semibold text-foreground">Execution history</h3>
                <p className="mt-2 text-sm text-muted-foreground">
                  Follow queued, running and completed optimization runs in a dedicated side rail.
                </p>
              </div>
              <div className="flex min-h-0 flex-1 flex-col gap-3">
                <div>
                  <div className="text-sm font-semibold text-foreground">History</div>
                  <div className="text-xs text-muted-foreground">Queued, active and completed jobs.</div>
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
