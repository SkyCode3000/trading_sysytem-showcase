import ChartPanel from '../ChartPanel'
import GridOptimizer from '../GridOptimizer'
import { runBacktest } from '../../lib/backtestRunner'

export default function OptimizerWorkspace() {
  return (
    <main className="flex-1 flex overflow-hidden">
      <div className="w-[420px] min-w-[360px] border-r border-border bg-background/60">
        <GridOptimizer
          embedded
          onSelectResult={(result) =>
            runBacktest({
              symbol: result.symbol,
              timeframe: result.timeframe,
              inputs: result.inputs,
            })
          }
        />
      </div>
      <div className="flex-1 min-w-0">
        <ChartPanel />
      </div>
    </main>
  )
}
