import ChartPanel from '../ChartPanel'
import BottomPanel from '../BottomPanel'
import BotsPanel from '../BotsPanel'
import WatchlistPanel from '../WatchlistPanel'

export default function BotsWorkspace() {
  return (
    <main className="flex-1 flex overflow-hidden">
      <div className="w-[360px] min-w-[320px] border-r border-border bg-background/60">
        <BotsPanel />
      </div>
      <div className="flex-1 flex flex-col min-w-0">
        <div className="flex-1 min-h-0 h-full">
          <ChartPanel />
        </div>
        <div className="h-72 border-t border-border">
          <BottomPanel />
        </div>
      </div>
      <WatchlistPanel />
    </main>
  )
}
