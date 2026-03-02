import { useState } from 'react'
import GridOptimizer from '../GridOptimizer'
import { runBacktest } from '../../lib/backtestRunner'

export default function OptimizerWorkspace() {
  const [resultsTarget, setResultsTarget] = useState<HTMLDivElement | null>(null)
  const [historyTarget, setHistoryTarget] = useState<HTMLDivElement | null>(null)

  return (
    <main className="flex-1 flex flex-col lg:flex-row overflow-hidden">
      <div className="w-full lg:w-[520px] lg:min-w-[420px] h-full border-b lg:border-b-0 lg:border-r border-border bg-background/60">
        <GridOptimizer
          embedded
          resultsPortal={resultsTarget}
          historyPortal={historyTarget}
          onSelectResult={(result) =>
            runBacktest({
              symbol: result.symbol,
              timeframe: result.timeframe,
              inputs: result.inputs,
            })
          }
        />
      </div>
      <div className="flex-1 min-w-0 bg-background/40 overflow-hidden">
        <div className="h-full w-full p-4">
          <div className="grid h-full grid-cols-1 gap-4 lg:grid-cols-2">
            <div ref={setResultsTarget} className="h-full min-h-0" />
            <div ref={setHistoryTarget} className="h-full min-h-0" />
          </div>
        </div>
      </div>
    </main>
  )
}
