import { shallow } from 'zustand/shallow'
import BotDetailsRail from '../BotDetailsRail'
import BotChartPanel from '../BotChartPanel'
import BotMarketDataController from '../BotMarketDataController'
import BotsPanel from '../BotsPanel'
import WatchlistPanel from '../WatchlistPanel'
import { useBotWorkspaceStore } from '../../store/botWorkspaceStore'

export default function BotsWorkspace() {
  const { selectedBotId } = useBotWorkspaceStore(
    (state) => ({ selectedBotId: state.selectedBotId }),
    shallow
  )
  

  return (
    <main className="flex-1 overflow-hidden px-4 pb-4">
      <div className="grid h-full min-h-0 gap-4 xl:grid-cols-[400px_minmax(0,1fr)_300px]">
        <div className="shell-panel min-h-0 overflow-hidden rounded-[28px]">
          <BotsPanel showDetails={false} />
        </div>

        <div className="shell-panel-soft flex min-h-0 flex-col overflow-hidden rounded-[28px]">
          <div className="border-b border-border/70 px-5 py-4">
            <h2 className="text-2xl font-semibold text-foreground">
              {selectedBotId ? 'Bot monitoring' : 'Bots'}
            </h2>
          </div>

          <BotMarketDataController />
          <div className="h-full flex-1 min-h-0 overflow-hidden">
            <BotChartPanel />
          </div>
        </div>

        <div className="flex min-h-0 flex-col gap-4">
          <div className="h-[34%] min-h-0">
            <WatchlistPanel />
          </div>
          <div className="min-h-0 flex-1">
            <BotDetailsRail />
          </div>
        </div>
      </div>
    </main>
  )
}
