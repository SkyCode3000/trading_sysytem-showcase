import { useEffect, useMemo, useRef, useState } from 'react'
import { useAppStore } from '../store/appStore'
import { formatPriceValue, resolveMainPriceFormat } from './chartCanvas/priceFormat'
import { mergeSyminfo } from '../lib/syminfo'
import { shallow } from 'zustand/shallow'
import EquityCurveChart from './EquityCurveChart'

export default function ResultsPanel() {
  const { result, error, engineNotice, bars, marketSyminfo } = useAppStore(
    (state) => ({
      result: state.result,
      error: state.error,
      engineNotice: state.engineNotice,
      bars: state.bars,
      marketSyminfo: state.marketSyminfo,
    }),
    shallow
  )
  
  const equityCurve = result?.equityCurve
  const syminfo = useMemo(
    () => mergeSyminfo(marketSyminfo ?? null, result?.syminfo ?? null),
    [marketSyminfo, result?.syminfo]
  )
  const mainPriceFormat = useMemo(
    () => resolveMainPriceFormat(syminfo, bars),
    [syminfo, bars]
  )
  const formatPrice = useMemo(
    () => (value: number) => formatPriceValue(value, mainPriceFormat),
    [mainPriceFormat]
  )
  const listRef = useRef<HTMLDivElement>(null)
  const [scrollTop, setScrollTop] = useState(0)
  const [viewportHeight, setViewportHeight] = useState(0)
  const hasResult = Boolean(result)

  useEffect(() => {
    if (!hasResult) return
    const element = listRef.current
    if (!element) return
    const updateHeight = () => setViewportHeight(element.clientHeight)
    updateHeight()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => updateHeight())
    observer.observe(element)
    return () => observer.disconnect()
  }, [hasResult])

  if (error) {
    if (!result) {
      return (
        <div className="h-full p-4 bg-destructive/10 text-destructive">
          <h3 className="font-bold mb-2">Error</h3>
          <p>{error}</p>
        </div>
      )
    }
  }

  if (!result) {
    return (
      <div className="h-full p-4 flex items-center justify-center text-muted-foreground">
        Run a backtest to see results
      </div>
    )
  }

  const { metrics, trades } = result
  const engineUsed = result.engineUsed
  const engineAttempted = result.engineAttempted
  const engineFallbackReason = result.engineFallbackReason
  const rowHeight = 28
  const overscan = 8
  const totalRows = trades.length
  const totalHeight = totalRows * rowHeight
  const startIndex = Math.max(0, Math.floor(scrollTop / rowHeight) - overscan)
  const endIndex = Math.min(
    totalRows,
    Math.ceil((scrollTop + viewportHeight) / rowHeight) + overscan
  )
  const visibleTrades = trades.slice(startIndex, endIndex)
  const topPadding = startIndex * rowHeight
  const bottomPadding = Math.max(
    0,
    totalHeight - topPadding - visibleTrades.length * rowHeight
  )

  return (
    <div className="h-full flex flex-col bg-background">
      {error ? (
        <div className="border-b border-[hsl(var(--tv-red)/0.25)] bg-[hsl(var(--tv-red)/0.08)] px-4 py-2 text-xs text-destructive">
          {error}
        </div>
      ) : null}
      <div className="flex min-h-0 flex-1">
      {/* Metrics */}
      <div className="w-80 border-r border-border p-4 overflow-y-auto">
        <h3 className="font-bold mb-4">Performance</h3>

        {(engineUsed || engineAttempted || engineFallbackReason || engineNotice) && (
          <div className="mb-4 text-xs">
            <div className="text-muted-foreground">Engine</div>
            <div className="text-foreground">
              {engineUsed ? engineUsed.toUpperCase() : 'CPU'}
              {engineAttempted && engineAttempted !== engineUsed ? ` (requested ${engineAttempted.toUpperCase()})` : ''}
            </div>
            {engineFallbackReason && (
              <div className="text-muted-foreground mt-1">
                Fallback: {engineFallbackReason}
              </div>
            )}
            {engineNotice && !engineFallbackReason && (
              <div className="text-muted-foreground mt-1">
                {engineNotice}
              </div>
            )}
          </div>
        )}
        
        {/* Equity Curve */}
        {equityCurve && equityCurve.length > 0 && (
          <div className="mb-4">
            <div className="text-xs text-muted-foreground mb-1">Equity Curve</div>
            <EquityCurveChart data={equityCurve} height={80} />
          </div>
        )}
        
        {metrics && (
          <div className="grid grid-cols-2 gap-2 text-sm">
            <div className="text-muted-foreground">Net Profit:</div>
            <div
              className={
                metrics.netProfit >= 0
                  ? 'text-[hsl(var(--tv-green))]'
                  : 'text-[hsl(var(--tv-red))]'
              }
            >
              ${metrics.netProfit.toFixed(2)} ({metrics.netProfitPercent.toFixed(2)}%)
            </div>
            
            <div className="text-muted-foreground">Total Trades:</div>
            <div>{metrics.totalTrades}</div>
            
            <div className="text-muted-foreground">Win Rate:</div>
            <div>{metrics.winRate.toFixed(1)}%</div>
            
            <div className="text-muted-foreground">Profit Factor:</div>
            <div>{metrics.profitFactor.toFixed(2)}</div>
            
            <div className="text-muted-foreground">Max Drawdown:</div>
            <div className="text-[hsl(var(--tv-red))]">
              ${metrics.maxDrawdown.toFixed(2)} ({metrics.maxDrawdownPercent.toFixed(2)}%)
            </div>
            
            <div className="text-muted-foreground">Winning:</div>
            <div className="text-[hsl(var(--tv-green))]">{metrics.winningTrades}</div>
            
            <div className="text-muted-foreground">Losing:</div>
            <div className="text-[hsl(var(--tv-red))]">{metrics.losingTrades}</div>
          </div>
        )}
      </div>
      
      {/* Trades */}
      <div className="flex-1 p-4 overflow-hidden flex flex-col">
        <h3 className="font-bold mb-4">Trades ({trades.length})</h3>
        {trades.length === 0 ? (
          <div className="text-sm text-muted-foreground">No trades recorded for this run.</div>
        ) : (
          <div
            className="flex-1 min-h-0 overflow-auto"
            ref={listRef}
            onScroll={(event) => setScrollTop(event.currentTarget.scrollTop)}
          >
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-background z-10">
                <tr className="text-left text-muted-foreground border-b border-border">
                  <th className="pb-2">ID</th>
                  <th className="pb-2">Direction</th>
                  <th className="pb-2">Entry</th>
                  <th className="pb-2">Exit</th>
                  <th className="pb-2">Qty</th>
                  <th className="pb-2">P&amp;L</th>
                </tr>
              </thead>
              <tbody>
                {topPadding > 0 && (
                  <tr aria-hidden="true">
                    <td colSpan={6} style={{ height: topPadding }} className="p-0 border-0" />
                  </tr>
                )}
                {visibleTrades.map((trade, i) => {
                  const rowIndex = startIndex + i
                  return (
                    <tr key={trade.id || rowIndex} className="border-b border-border/50 h-7">
                      <td className="py-1">{trade.id || rowIndex}</td>
                      <td
                        className={
                          trade.direction === 'Long'
                            ? 'text-[hsl(var(--tv-green))]'
                            : 'text-[hsl(var(--tv-red))]'
                        }
                      >
                        {trade.direction || 'N/A'}
                      </td>
                      <td>${formatPrice(trade.entryPrice || 0)}</td>
                      <td>${formatPrice(trade.exitPrice || 0)}</td>
                      <td>{trade.qty || 0}</td>
                      <td
                        className={
                          (trade.pnl || 0) >= 0
                            ? 'text-[hsl(var(--tv-green))]'
                            : 'text-[hsl(var(--tv-red))]'
                        }
                      >
                        ${(trade.pnl || 0).toFixed(2)}
                      </td>
                    </tr>
                  )
                })}
                {bottomPadding > 0 && (
                  <tr aria-hidden="true">
                    <td colSpan={6} style={{ height: bottomPadding }} className="p-0 border-0" />
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
      </div>
    </div>
  )
}
