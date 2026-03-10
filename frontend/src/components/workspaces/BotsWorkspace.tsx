import { Activity, Bot, RadioTower, ShieldCheck } from 'lucide-react'
import { shallow } from 'zustand/shallow'
import BotDetailsRail from '../BotDetailsRail'
import BotChartPanel from '../BotChartPanel'
import BotMarketDataController from '../BotMarketDataController'
import BotsPanel from '../BotsPanel'
import WatchlistPanel from '../WatchlistPanel'
import { useBotChartStore } from '../../store/botChartStore'
import { useBotWorkspaceStore } from '../../store/botWorkspaceStore'

export default function BotsWorkspace() {
  const { selectedBotId } = useBotWorkspaceStore(
    (state) => ({ selectedBotId: state.selectedBotId }),
    shallow
  )
  const { symbol, timeframe } = useBotChartStore(
    (state) => ({
      symbol: state.symbol,
      timeframe: state.timeframe,
    }),
    shallow
  )

  return (
    <main className="flex-1 overflow-hidden px-4 pb-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3 px-1">
        <div>
          <div className="section-kicker">Operations layout</div>
          <div className="mt-1 text-sm text-muted-foreground">
            Dedicated control room for bot orchestration, live market context and operational awareness.
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <span className="surface-chip"><strong>{selectedBotId ? '1 selected' : 'No bot selected'}</strong></span>
          {symbol && <span className="surface-chip"><strong>{symbol}</strong></span>}
          {timeframe && <span className="surface-chip"><strong>{timeframe}</strong></span>}
        </div>
      </div>

      <div className="grid h-full min-h-0 gap-4 xl:grid-cols-[400px_minmax(0,1fr)_300px]">
        <div className="shell-panel min-h-0 overflow-hidden rounded-[28px]">
          <BotsPanel showDetails={false} />
        </div>

        <div className="shell-panel-soft flex min-h-0 flex-col overflow-hidden rounded-[28px]">
          <div className="border-b border-border/70 px-5 py-4">
            <div className="section-kicker">Live execution view</div>
            <div className="mt-1 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-2xl font-semibold text-foreground">Bot monitoring cockpit</h2>
                <p className="mt-2 text-sm text-muted-foreground">
                  Chart-first control room for execution, runtime status and market reaction.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <span className="surface-chip"><strong>Execution</strong> live</span>
                <span className="surface-chip"><strong>Response</strong> immediate</span>
              </div>
            </div>
          </div>

          <div className="grid gap-3 border-b border-border/70 px-5 py-4 md:grid-cols-4">
            <div className="shell-panel-soft rounded-[20px] p-4">
              <div className="flex items-center gap-2 text-xs uppercase tracking-[0.18em] text-muted-foreground">
                <Bot size={14} /> Bot focus
              </div>
              <div className="mt-3 text-base font-semibold text-foreground">
                {selectedBotId ? 'Selected and active workspace' : 'Choose a bot to engage'}
              </div>
            </div>
            <div className="shell-panel-soft rounded-[20px] p-4">
              <div className="flex items-center gap-2 text-xs uppercase tracking-[0.18em] text-muted-foreground">
                <RadioTower size={14} /> Market feed
              </div>
              <div className="mt-3 text-base font-semibold text-foreground">Realtime chart context</div>
            </div>
            <div className="shell-panel-soft rounded-[20px] p-4">
              <div className="flex items-center gap-2 text-xs uppercase tracking-[0.18em] text-muted-foreground">
                <ShieldCheck size={14} /> Controls
              </div>
              <div className="mt-3 text-base font-semibold text-foreground">Start, stop and close positions</div>
            </div>
            <div className="shell-panel-soft rounded-[20px] p-4">
              <div className="flex items-center gap-2 text-xs uppercase tracking-[0.18em] text-muted-foreground">
                <Activity size={14} /> Audit trail
              </div>
              <div className="mt-3 text-base font-semibold text-foreground">Orders, fills and logs on demand</div>
            </div>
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
