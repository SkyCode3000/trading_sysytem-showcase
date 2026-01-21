import ReactECharts from 'echarts-for-react'
import { useMemo } from 'react'
import { useAppStore } from '../store/appStore'
import { formatPriceValue, resolveMainPriceFormat } from './chartCanvas/priceFormat'
import { mergeSyminfo } from '../lib/syminfo'
import { shallow } from 'zustand/shallow'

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
  const equityOption = useMemo(() => {
    if (!equityCurve || equityCurve.length === 0) return null
    const isUp = equityCurve[equityCurve.length - 1] >= equityCurve[0]
    return {
      backgroundColor: 'transparent',
      animation: false,
      grid: { left: 40, right: 10, top: 10, bottom: 20 },
      xAxis: { type: 'category', show: false, data: equityCurve.map((_: number, i: number) => i) },
      yAxis: {
        type: 'value',
        splitLine: { lineStyle: { color: '#2A2E39' } },
        axisLabel: { fontSize: 10, color: '#B2B5BE' },
      },
      series: [
        {
          type: 'line',
          data: equityCurve,
          smooth: true,
          lineStyle: { color: isUp ? '#26A69A' : '#EF5350', width: 2 },
          areaStyle: { color: isUp ? 'rgba(38, 166, 154, 0.15)' : 'rgba(239, 83, 80, 0.15)' },
          showSymbol: false,
        },
      ],
    }
  }, [equityCurve])

  if (error) {
    return (
      <div className="h-full p-4 bg-destructive/10 text-destructive">
        <h3 className="font-bold mb-2">Error</h3>
        <p>{error}</p>
      </div>
    )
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

  return (
    <div className="h-full flex bg-background">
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
        {equityOption && (
          <div className="mb-4">
            <div className="text-xs text-muted-foreground mb-1">Equity Curve</div>
            <ReactECharts option={equityOption} style={{ height: 80 }} opts={{ renderer: 'canvas' }} />
          </div>
        )}
        
        {metrics && (
          <div className="grid grid-cols-2 gap-2 text-sm">
            <div className="text-muted-foreground">Net Profit:</div>
            <div className={metrics.netProfit >= 0 ? 'text-green-500' : 'text-red-500'}>
              ${metrics.netProfit.toFixed(2)} ({metrics.netProfitPercent.toFixed(2)}%)
            </div>
            
            <div className="text-muted-foreground">Total Trades:</div>
            <div>{metrics.totalTrades}</div>
            
            <div className="text-muted-foreground">Win Rate:</div>
            <div>{metrics.winRate.toFixed(1)}%</div>
            
            <div className="text-muted-foreground">Profit Factor:</div>
            <div>{metrics.profitFactor.toFixed(2)}</div>
            
            <div className="text-muted-foreground">Max Drawdown:</div>
            <div className="text-red-500">
              ${metrics.maxDrawdown.toFixed(2)} ({metrics.maxDrawdownPercent.toFixed(2)}%)
            </div>
            
            <div className="text-muted-foreground">Winning:</div>
            <div className="text-green-500">{metrics.winningTrades}</div>
            
            <div className="text-muted-foreground">Losing:</div>
            <div className="text-red-500">{metrics.losingTrades}</div>
          </div>
        )}
      </div>
      
      {/* Trades */}
      <div className="flex-1 p-4 overflow-y-auto">
        <h3 className="font-bold mb-4">Trades ({trades.length})</h3>
        {trades.length === 0 ? (
          <div className="text-sm text-muted-foreground">No trades recorded for this run.</div>
        ) : (
          <div className="overflow-auto">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-background">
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
                {trades.slice(0, 50).map((trade, i) => (
                  <tr key={i} className="border-b border-border/50">
                    <td className="py-1">{trade.id || i}</td>
                    <td className={trade.direction === 'Long' ? 'text-green-500' : 'text-red-500'}>
                      {trade.direction || 'N/A'}
                    </td>
                    <td>${formatPrice(trade.entryPrice || 0)}</td>
                    <td>${formatPrice(trade.exitPrice || 0)}</td>
                    <td>{trade.qty || 0}</td>
                    <td className={(trade.pnl || 0) >= 0 ? 'text-green-500' : 'text-red-500'}>
                      ${(trade.pnl || 0).toFixed(2)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {trades.length > 50 && (
          <p className="text-muted-foreground mt-2 text-sm">
            Showing first 50 of {trades.length} trades
          </p>
        )}
      </div>
    </div>
  )
}
