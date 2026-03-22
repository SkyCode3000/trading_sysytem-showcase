import { createPortal } from 'react-dom'
import type { GridResult } from '../../lib/api'
import Button from '../ui/Button'
import { Panel, PanelContent, PanelHeader, PanelTitle } from '../ui/Panel'

interface StrategyRef {
  id: string
  code: string
}

interface SelectedResultView extends Record<string, unknown> {
  symbol?: string
  timeframe?: string
  inputs?: Record<string, unknown>
  total_return_pct?: number
  sharpe_ratio?: number
  profit_factor?: number | null
  win_rate?: number
}

interface GridOptimizerDetailPanelProps {
  detailPortal?: HTMLElement | null
  selectedResult: GridResult | null
  selectedResultView: SelectedResultView | null
  selectedStrategy: StrategyRef | null
  onSelectResult?: (result: GridResult) => void
  onOpenStudio?: () => void
  onCreateBot?: () => void
  setCurrentStrategy: (strategy: StrategyRef | null) => void
  setCode: (code: string) => void
  setSymbol: (symbol: string) => void
  setTimeframe: (timeframe: string) => void
  setInputValues: (values: Record<string, unknown>) => void
  setBotDraft: (draft: {
    strategyId: string
    symbol: string
    timeframe: string
    inputs: Record<string, unknown>
  }) => void
  formatWinRate: (value: number | null | undefined) => string
}

export default function GridOptimizerDetailPanel({
  detailPortal,
  selectedResult,
  selectedResultView,
  selectedStrategy,
  onSelectResult,
  onOpenStudio,
  onCreateBot,
  setCurrentStrategy,
  setCode,
  setSymbol,
  setTimeframe,
  setInputValues,
  setBotDraft,
  formatWinRate,
}: GridOptimizerDetailPanelProps) {
  const panel = selectedResultView ? (
    <Panel className="h-full">
      <PanelHeader>
        <PanelTitle>Selected result</PanelTitle>
      </PanelHeader>
      <PanelContent className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <div className="shell-panel-soft rounded-[18px] p-3">
            <div className="text-[11px] uppercase tracking-[0.18em] text-muted-foreground">Symbol</div>
            <div className="mt-2 text-sm font-semibold text-foreground">{selectedResultView.symbol ?? '--'}</div>
          </div>
          <div className="shell-panel-soft rounded-[18px] p-3">
            <div className="text-[11px] uppercase tracking-[0.18em] text-muted-foreground">Timeframe</div>
            <div className="mt-2 text-sm font-semibold text-foreground">{selectedResultView.timeframe ?? '--'}</div>
          </div>
          <div className="shell-panel-soft rounded-[18px] p-3">
            <div className="text-[11px] uppercase tracking-[0.18em] text-muted-foreground">Return %</div>
            <div className="mt-2 text-sm font-semibold text-foreground">
              {typeof selectedResultView.total_return_pct === 'number'
                ? selectedResultView.total_return_pct.toFixed(2)
                : '--'}
            </div>
          </div>
          <div className="shell-panel-soft rounded-[18px] p-3">
            <div className="text-[11px] uppercase tracking-[0.18em] text-muted-foreground">Sharpe</div>
            <div className="mt-2 text-sm font-semibold text-foreground">
              {typeof selectedResultView.sharpe_ratio === 'number'
                ? selectedResultView.sharpe_ratio.toFixed(2)
                : '--'}
            </div>
          </div>
          <div className="shell-panel-soft rounded-[18px] p-3">
            <div className="text-[11px] uppercase tracking-[0.18em] text-muted-foreground">Profit factor</div>
            <div className="mt-2 text-sm font-semibold text-foreground">
              {typeof selectedResultView.profit_factor === 'number'
                ? selectedResultView.profit_factor.toFixed(2)
                : '--'}
            </div>
          </div>
          <div className="shell-panel-soft rounded-[18px] p-3">
            <div className="text-[11px] uppercase tracking-[0.18em] text-muted-foreground">Win rate</div>
            <div className="mt-2 text-sm font-semibold text-foreground">
              {typeof selectedResultView.win_rate === 'number'
                ? formatWinRate(selectedResultView.win_rate)
                : '--'}
            </div>
          </div>
        </div>

        <div>
          <div className="mb-2 text-sm font-semibold text-foreground">Parameter preset</div>
          <div className="space-y-2">
            {Object.entries(selectedResultView.inputs ?? {}).length === 0 ? (
              <div className="text-xs text-muted-foreground">No parameter overrides in this result.</div>
            ) : (
              Object.entries(selectedResultView.inputs ?? {}).map(([key, value]) => (
                <div
                  key={key}
                  className="flex items-center justify-between rounded-2xl border border-border/70 bg-[hsl(var(--surface-soft)/0.35)] px-3 py-2 text-xs"
                >
                  <span className="text-muted-foreground">{key}</span>
                  <span className="font-medium text-foreground">{String(value)}</span>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2">
          <Button
            variant="primary"
            size="sm"
            onClick={() => {
              if (!selectedResult) return
              onSelectResult?.(selectedResult)
            }}
          >
            Backtest selected result
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              if (!selectedStrategy || !selectedResultView) return
              setCurrentStrategy(selectedStrategy)
              setCode(selectedStrategy.code)
              if (selectedResultView.symbol) setSymbol(selectedResultView.symbol)
              if (selectedResultView.timeframe) setTimeframe(selectedResultView.timeframe)
              setInputValues((selectedResultView.inputs as Record<string, unknown>) ?? {})
              onOpenStudio?.()
            }}
          >
            Open in Studio
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              if (!selectedStrategy || !selectedResultView.symbol || !selectedResultView.timeframe) {
                return
              }
              setBotDraft({
                strategyId: selectedStrategy.id,
                symbol: selectedResultView.symbol,
                timeframe: selectedResultView.timeframe,
                inputs: (selectedResultView.inputs as Record<string, unknown>) ?? {},
              })
              onCreateBot?.()
            }}
          >
            Create bot from result
          </Button>
        </div>
      </PanelContent>
    </Panel>
  ) : (
    <Panel className="h-full">
      <PanelHeader>
        <PanelTitle>Selected result</PanelTitle>
      </PanelHeader>
      <PanelContent className="text-sm text-muted-foreground">
        Run optimization to inspect a configuration here.
      </PanelContent>
    </Panel>
  )

  return detailPortal ? createPortal(panel, detailPortal) : panel
}
