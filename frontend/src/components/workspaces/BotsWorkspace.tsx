import BotChartPanel from '../BotChartPanel'
import BotMarketDataController from '../BotMarketDataController'
import BotsPanel from '../BotsPanel'
import WatchlistPanel from '../WatchlistPanel'

export default function BotsWorkspace() {
  return (
    <main className="flex-1 flex overflow-hidden">
      <div className="w-[360px] min-w-[320px] border-r border-border bg-background/60">
        <BotsPanel />
      </div>
      <div className="flex-1 flex flex-col min-w-0">
        <BotMarketDataController />
        <div className="flex-1 min-h-0 h-full">
          <BotChartPanel />
        </div>
      </div>
      <WatchlistPanel />
    </main>
  )
}
