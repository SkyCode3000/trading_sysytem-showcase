import { shallow } from 'zustand/shallow'
import BotDetailsRail from '../BotDetailsRail'
import BotChartPanel from '../BotChartPanel'
import BotMarketDataController from '../BotMarketDataController'
import BotsPanel from '../BotsPanel'
import { useBotWorkspaceStore } from '../../store/botWorkspaceStore'

export default function BotsWorkspace() {
  const { selectedBotId } = useBotWorkspaceStore(
    (state) => ({ selectedBotId: state.selectedBotId }),
    shallow
  )
  

  return (
    <main className="flex-1 overflow-hidden px-4 pb-4">
      <div className="grid h-full min-h-0 gap-4 xl:grid-cols-[390px_minmax(0,1fr)_320px]">
        <div className="shell-panel min-h-0 overflow-hidden rounded-[28px]">
          <BotsPanel />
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

        <div className="min-h-0">
          <BotDetailsRail />
        </div>
      </div>
    </main>
  )
}
