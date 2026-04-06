import { Activity, Bot, Cpu, Radio, Workflow } from 'lucide-react'
import { shallow } from 'zustand/shallow'
import { useAppStore } from '../store/appStore'
import { useBotWorkspaceStore } from '../store/botWorkspaceStore'

export default function GlobalStatusBar() {
  const { symbol, timeframe, backtestEngine, isLoading, error, currentStrategy } = useAppStore(
    (state) => ({
      symbol: state.symbol,
      timeframe: state.timeframe,
      backtestEngine: state.backtestEngine,
      isLoading: state.isLoading,
      error: state.error,
      currentStrategy: state.currentStrategy,
    }),
    shallow
  )
  const { selectedBotId } = useBotWorkspaceStore(
    (state) => ({ selectedBotId: state.selectedBotId }),
    shallow
  )

  const runtimeLabel = isLoading ? 'Running' : error ? 'Attention' : 'Ready'

  return (
    <div className="px-4 pb-3">
      <div className="shell-panel-soft flex flex-wrap items-center gap-2 rounded-[18px] px-4 py-3 text-xs text-muted-foreground">
        <span className="surface-chip">
          <Workflow size={12} />
          <strong>{currentStrategy?.name ?? 'Unsaved strategy'}</strong>
        </span>
        <span className="surface-chip">
          <Radio size={12} />
          <strong>{symbol}</strong>
        </span>
        <span className="surface-chip">
          <Activity size={12} />
          <strong>{timeframe}</strong>
        </span>
        <span className="surface-chip">
          <Cpu size={12} />
          <strong>{backtestEngine.toUpperCase()}</strong>
        </span>
        <span className="surface-chip">
          <Activity size={12} />
          <strong>{runtimeLabel}</strong>
        </span>
        <span className="surface-chip">
          <Bot size={12} />
          <strong>{selectedBotId ? 'Bot selected' : 'No bot selected'}</strong>
        </span>
      </div>
    </div>
  )
}
