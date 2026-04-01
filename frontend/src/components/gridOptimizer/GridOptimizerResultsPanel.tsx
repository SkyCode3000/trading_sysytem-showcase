import { createPortal } from 'react-dom'
import type { GridResult } from '../../lib/api'
import { Panel, PanelContent, PanelHeader, PanelTitle } from '../ui/Panel'

interface GridOptimizerResultsPanelProps {
  resultsPortal?: HTMLElement | null
  results: GridResult[]
  totalConfigs: number
  executionTime: number
  activeRunId: string | null
  selectedIndex: number | null
  setSelectedIndex: (index: number) => void
  onSelectResult?: (result: GridResult) => void
}

export default function GridOptimizerResultsPanel({
  resultsPortal,
  results,
  totalConfigs,
  executionTime,
  activeRunId,
  selectedIndex,
  setSelectedIndex,
  onSelectResult,
}: GridOptimizerResultsPanelProps) {
  const formatCount = (value: number) => new Intl.NumberFormat('en-US').format(Math.floor(value))
  const shouldShow = results.length > 0 || Boolean(resultsPortal)
  if (!shouldShow) return null

  const panel = (
    <Panel className={`flex flex-col ${resultsPortal ? 'h-full min-h-0' : ''}`}>
      <PanelHeader className="px-4 py-3">
        <PanelTitle>
          {totalConfigs > 0
            ? `Results (${formatCount(results.length)} of ${formatCount(totalConfigs)} configs)`
            : `Results (${formatCount(results.length)})`}
        </PanelTitle>
        {executionTime > 0 && <span className="text-sm text-muted-foreground">{formatCount(executionTime)} ms</span>}
      </PanelHeader>
      {results.length > 0 ? (
        <div className="flex-1 min-h-0 overflow-auto">
          <table className="w-full text-sm">
            <thead className="bg-secondary">
              <tr>
                <th className="px-3 py-2 text-left">#</th>
                <th className="px-3 py-2 text-left">Symbol</th>
                <th className="px-3 py-2 text-left">TF</th>
                <th className="px-3 py-2 text-left">Params</th>
                <th className="px-3 py-2 text-right">Return %</th>
                <th className="px-3 py-2 text-right">Trades</th>
                <th className="px-3 py-2 text-right">Win %</th>
                <th className="px-3 py-2 text-right">DD %</th>
                <th className="px-3 py-2 text-right">Sharpe</th>
                <th className="px-3 py-2 text-right">PF</th>
              </tr>
            </thead>
            <tbody>
              {results.map((result, index) => (
                <tr
                  key={`${activeRunId ?? 'static'}-${index}`}
                  className={`border-t border-border transition-colors hover:bg-secondary/40 ${selectedIndex === index ? 'bg-primary/10 ring-1 ring-inset ring-primary/30' : ''}`}
                  onClick={() => {
                    setSelectedIndex(index)
                    onSelectResult?.(result)
                  }}
                >
                  <td className="px-3 py-2">
                    <div className="flex items-center gap-2">
                      <span>{index + 1}</span>
                      {selectedIndex === index && <span className="surface-chip"><strong>Selected</strong></span>}
                    </div>
                  </td>
                  <td className="px-3 py-2">{result.symbol}</td>
                  <td className="px-3 py-2">{result.timeframe}</td>
                  <td className="px-3 py-2 font-mono text-xs">{Object.entries(result.inputs).map(([k, v]) => `${k}=${v}`).join(', ')}</td>
                  <td className={`px-3 py-2 text-right ${result.total_return_pct >= 0 ? 'text-[hsl(var(--tv-green))]' : 'text-[hsl(var(--tv-red))]'}`}>{result.total_return_pct.toFixed(2)}%</td>
                  <td className="px-3 py-2 text-right">{result.num_trades}</td>
                  <td className="px-3 py-2 text-right">{(result.win_rate > 1 ? result.win_rate : result.win_rate * 100).toFixed(1)}%</td>
                  <td className="px-3 py-2 text-right text-[hsl(var(--tv-red))]">{result.max_drawdown_pct.toFixed(2)}%</td>
                  <td className="px-3 py-2 text-right">{result.sharpe_ratio.toFixed(2)}</td>
                  <td className="px-3 py-2 text-right">{(result.profit_factor ?? 0).toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <PanelContent className="text-sm text-muted-foreground">No results yet.</PanelContent>
      )}
    </Panel>
  )

  return resultsPortal ? createPortal(panel, resultsPortal) : panel
}
