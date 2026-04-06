import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import type { GridOptimizeRequest, GridResult, InputSchemaItem } from '../../lib/api'
import { Panel, PanelContent, PanelHeader, PanelTitle } from '../ui/Panel'
import {
  buildOptimizerParamColumns,
  formatOptimizerParamValue,
  groupOptimizerResults,
} from './resultsTree'

interface GridOptimizerResultsPanelProps {
  resultsPortal?: HTMLElement | null
  results: GridResult[]
  totalConfigs: number
  executionTime: number
  activeRunId: string | null
  activeRunRequest: GridOptimizeRequest | null
  activeRunInputSchema: InputSchemaItem[]
  strategyCode?: string | null
  onBacktestResult?: (result: GridResult) => void
  onOpenResultInStudio?: (result: GridResult) => void
  onCreateBotFromResult?: (result: GridResult) => void
}

function SummaryMetric({
  label,
  value,
  valueClassName,
}: {
  label: string
  value: string
  valueClassName?: string
}) {
  return (
    <div className="text-right">
      <div className="text-[10px] uppercase tracking-[0.18em] text-muted-foreground">{label}</div>
      <div className={`mt-1 text-sm font-semibold ${valueClassName ?? 'text-foreground'}`}>{value}</div>
    </div>
  )
}

const formatCount = (value: number) => new Intl.NumberFormat('en-US').format(Math.floor(value))

const formatWinRate = (value: number) => `${(value > 1 ? value : value * 100).toFixed(1)}%`

function RowActionButton({
  label,
  onClick,
}: {
  label: string
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="rounded-full border border-border/70 bg-background/60 px-2.5 py-1 text-[11px] font-medium text-muted-foreground transition hover:border-primary/35 hover:text-foreground"
    >
      {label}
    </button>
  )
}

export default function GridOptimizerResultsPanel({
  resultsPortal,
  results,
  totalConfigs,
  executionTime,
  activeRunId,
  activeRunRequest,
  activeRunInputSchema,
  strategyCode,
  onBacktestResult,
  onOpenResultInStudio,
  onCreateBotFromResult,
}: GridOptimizerResultsPanelProps) {
  const shouldShow = results.length > 0 || Boolean(resultsPortal)
  const paramColumns = useMemo(
    () => buildOptimizerParamColumns(activeRunInputSchema, activeRunRequest, results, strategyCode),
    [activeRunInputSchema, activeRunRequest, results, strategyCode]
  )
  const groupedResults = useMemo(
    () => groupOptimizerResults(results, activeRunRequest?.sort_by),
    [activeRunRequest?.sort_by, results]
  )
  const [expandedSymbols, setExpandedSymbols] = useState<Set<string>>(new Set())
  const [expandedTimeframes, setExpandedTimeframes] = useState<Set<string>>(new Set())

  useEffect(() => {
    setExpandedSymbols(new Set())
    setExpandedTimeframes(new Set())
  }, [activeRunId])

  useEffect(() => {
    if (groupedResults.length === 0) {
      setExpandedSymbols(new Set())
      setExpandedTimeframes(new Set())
      return
    }

    setExpandedSymbols((prev) => {
      if (prev.size > 0) return prev
      return new Set([groupedResults[0].symbol])
    })

    setExpandedTimeframes((prev) => {
      if (prev.size > 0) return prev
      const firstTimeframeKey = groupedResults[0].timeframes[0]?.key
      return firstTimeframeKey ? new Set([firstTimeframeKey]) : new Set()
    })
  }, [groupedResults])

  if (!shouldShow) return null

  const toggleSymbol = (symbol: string, firstTimeframeKey?: string) => {
    setExpandedSymbols((prev) => {
      const next = new Set(prev)
      if (next.has(symbol)) next.delete(symbol)
      else next.add(symbol)
      return next
    })

    setExpandedTimeframes((prev) => {
      const next = new Set(prev)
      if (expandedSymbols.has(symbol)) {
        for (const key of Array.from(next)) {
          if (key.startsWith(`${symbol}::`)) next.delete(key)
        }
      } else if (firstTimeframeKey) {
        next.add(firstTimeframeKey)
      }
      return next
    })
  }

  const toggleTimeframe = (key: string) => {
    setExpandedTimeframes((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  const panel = (
    <Panel className={`flex flex-col ${resultsPortal ? 'h-full min-h-0' : ''}`}>
      <PanelHeader className="px-4 py-3">
        <PanelTitle>
          {totalConfigs > 0
            ? `Results (${formatCount(results.length)} of ${formatCount(totalConfigs)} configs)`
            : `Results (${formatCount(results.length)})`}
        </PanelTitle>
        <div className="flex items-center gap-3 text-xs text-muted-foreground">
          {paramColumns.length > 0 && <span>{formatCount(paramColumns.length)} scanned params</span>}
          {executionTime > 0 && <span>{formatCount(executionTime)} ms</span>}
        </div>
      </PanelHeader>
      {results.length > 0 ? (
        <div className="flex-1 min-h-0 overflow-auto p-3">
          <div className="min-w-max space-y-3">
            {groupedResults.map((symbolGroup) => {
              const symbolExpanded = expandedSymbols.has(symbolGroup.symbol)
              return (
                <section
                  key={symbolGroup.symbol}
                  className="overflow-hidden rounded-[22px] border border-border/70 bg-[hsl(var(--surface-soft)/0.3)]"
                >
                  <button
                    type="button"
                    className="flex w-full items-center justify-between gap-4 border-b border-border/60 bg-[hsl(var(--surface-soft)/0.5)] px-4 py-3 text-left transition-colors hover:bg-[hsl(var(--surface-soft)/0.72)]"
                    onClick={() => toggleSymbol(symbolGroup.symbol, symbolGroup.timeframes[0]?.key)}
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-border/70 bg-background/50 text-xs font-semibold text-muted-foreground">
                        {symbolExpanded ? '-' : '+'}
                      </span>
                      <div className="min-w-0">
                        <div className="truncate text-sm font-semibold text-foreground">{symbolGroup.symbol}</div>
                        <div className="mt-1 text-xs text-muted-foreground">
                          {formatCount(symbolGroup.rows.length)} results across {formatCount(symbolGroup.timeframes.length)} timeframes
                        </div>
                      </div>
                    </div>
                    <div className="grid shrink-0 grid-cols-3 gap-5">
                      <SummaryMetric
                        label="Best Return"
                        value={`${symbolGroup.bestResult?.total_return_pct.toFixed(2) ?? '--'}%`}
                        valueClassName={
                          symbolGroup.bestResult && symbolGroup.bestResult.total_return_pct >= 0
                            ? 'text-[hsl(var(--tv-green))]'
                            : 'text-[hsl(var(--tv-red))]'
                        }
                      />
                      <SummaryMetric
                        label="Best Sharpe"
                        value={symbolGroup.bestResult ? symbolGroup.bestResult.sharpe_ratio.toFixed(2) : '--'}
                      />
                      <SummaryMetric
                        label="Best Win %"
                        value={symbolGroup.bestResult ? formatWinRate(symbolGroup.bestResult.win_rate) : '--'}
                      />
                    </div>
                  </button>

                  {symbolExpanded && (
                    <div className="space-y-3 p-3">
                      {symbolGroup.timeframes.map((timeframeGroup) => {
                        const timeframeExpanded = expandedTimeframes.has(timeframeGroup.key)
                        return (
                          <section
                            key={timeframeGroup.key}
                            className="overflow-hidden rounded-[18px] border border-border/60 bg-[hsl(var(--surface-soft)/0.28)]"
                          >
                            <button
                              type="button"
                              className="flex w-full items-center justify-between gap-4 border-b border-border/60 px-4 py-3 text-left transition-colors hover:bg-[hsl(var(--surface-soft)/0.45)]"
                              onClick={() => toggleTimeframe(timeframeGroup.key)}
                            >
                              <div className="flex min-w-0 items-center gap-3">
                                <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-border/60 bg-background/40 text-[11px] font-semibold text-muted-foreground">
                                  {timeframeExpanded ? '-' : '+'}
                                </span>
                                <div className="min-w-0">
                                  <div className="truncate text-sm font-medium text-foreground">
                                    {timeframeGroup.timeframe}
                                  </div>
                                  <div className="mt-1 text-xs text-muted-foreground">
                                    {formatCount(timeframeGroup.rows.length)} scanned configs
                                  </div>
                                </div>
                              </div>
                              <div className="grid shrink-0 grid-cols-3 gap-5">
                                <SummaryMetric
                                  label="Best Return"
                                  value={`${timeframeGroup.bestResult?.total_return_pct.toFixed(2) ?? '--'}%`}
                                  valueClassName={
                                    timeframeGroup.bestResult && timeframeGroup.bestResult.total_return_pct >= 0
                                      ? 'text-[hsl(var(--tv-green))]'
                                      : 'text-[hsl(var(--tv-red))]'
                                  }
                                />
                                <SummaryMetric
                                  label="Drawdown"
                                  value={timeframeGroup.bestResult ? `${timeframeGroup.bestResult.max_drawdown_pct.toFixed(2)}%` : '--'}
                                  valueClassName="text-[hsl(var(--tv-red))]"
                                />
                                <SummaryMetric
                                  label="Profit Factor"
                                  value={
                                    timeframeGroup.bestResult
                                      ? (timeframeGroup.bestResult.profit_factor ?? 0).toFixed(2)
                                      : '--'
                                  }
                                />
                              </div>
                            </button>

                            {timeframeExpanded && (
                              <div className="overflow-auto">
                                <table className="w-full min-w-max text-sm">
                                  <thead className="bg-secondary/80">
                                    <tr>
                                      <th className="px-3 py-2 text-left">#</th>
                                      {paramColumns.map((column) => (
                                        <th key={column.id} className="px-3 py-2 text-left">
                                          {column.label}
                                        </th>
                                      ))}
                                      <th className="px-3 py-2 text-right">Return %</th>
                                      <th className="px-3 py-2 text-right">Trades</th>
                                      <th className="px-3 py-2 text-right">Win %</th>
                                      <th className="px-3 py-2 text-right">DD %</th>
                                      <th className="px-3 py-2 text-right">Sharpe</th>
                                      <th className="px-3 py-2 text-right">PF</th>
                                      <th className="px-3 py-2 text-left">Actions</th>
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {timeframeGroup.rows.map(({ index, result }) => (
                                      <tr
                                        key={`${activeRunId ?? 'static'}-${index}`}
                                        className="border-t border-border transition-colors hover:bg-secondary/30"
                                      >
                                        <td className="px-3 py-2">
                                          <span>{index + 1}</span>
                                        </td>
                                        {paramColumns.map((column) => (
                                          <td
                                            key={`${index}-${column.id}`}
                                            className="px-3 py-2 font-mono text-xs text-foreground"
                                          >
                                            {formatOptimizerParamValue(result.inputs?.[column.id])}
                                          </td>
                                        ))}
                                        <td
                                          className={`px-3 py-2 text-right ${
                                            result.total_return_pct >= 0
                                              ? 'text-[hsl(var(--tv-green))]'
                                              : 'text-[hsl(var(--tv-red))]'
                                          }`}
                                        >
                                          {result.total_return_pct.toFixed(2)}%
                                        </td>
                                        <td className="px-3 py-2 text-right">{result.num_trades}</td>
                                        <td className="px-3 py-2 text-right">{formatWinRate(result.win_rate)}</td>
                                        <td className="px-3 py-2 text-right text-[hsl(var(--tv-red))]">
                                          {result.max_drawdown_pct.toFixed(2)}%
                                        </td>
                                        <td className="px-3 py-2 text-right">{result.sharpe_ratio.toFixed(2)}</td>
                                        <td className="px-3 py-2 text-right">
                                          {(result.profit_factor ?? 0).toFixed(2)}
                                        </td>
                                        <td className="px-3 py-2">
                                          <div className="flex flex-wrap items-center gap-2">
                                            <RowActionButton
                                              label="Backtest"
                                              onClick={() => onBacktestResult?.(result)}
                                            />
                                            <RowActionButton
                                              label="Studio"
                                              onClick={() => onOpenResultInStudio?.(result)}
                                            />
                                            <RowActionButton
                                              label="Bot"
                                              onClick={() => onCreateBotFromResult?.(result)}
                                            />
                                          </div>
                                        </td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            )}
                          </section>
                        )
                      })}
                    </div>
                  )}
                </section>
              )
            })}
          </div>
        </div>
      ) : (
        <PanelContent className="text-sm text-muted-foreground">No results yet.</PanelContent>
      )}
    </Panel>
  )

  return resultsPortal ? createPortal(panel, resultsPortal) : panel
}
