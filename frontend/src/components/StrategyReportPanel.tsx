import { useCallback, useMemo, useState } from 'react'
import { useAppStore } from '../store/appStore'
import { shallow } from 'zustand/shallow'
import { Calendar, Crosshair, Download, Info } from 'lucide-react'
import { mergeSyminfo } from '../lib/syminfo'
import type { OhlcvBar } from '../store/appStore'
import EquityCurveChart from './EquityCurveChart'

export default function StrategyReportPanel() {
  const [activeTab, setActiveTab] = useState<'report' | 'trading'>('report')
  const [subTab, setSubTab] = useState<'metrics' | 'trades'>('metrics')

  const {
    result,
    bars,
    marketSyminfo,
    strategyProperties,
    setChartViewRange,
  } = useAppStore(
    (state) => ({
      result: state.result,
      bars: state.bars,
      marketSyminfo: state.marketSyminfo,
      strategyProperties: state.strategyProperties,
      setChartViewRange: state.setChartViewRange,
    }),
    shallow
  )

  const metrics = result?.metrics
  const trades = useMemo(() => result?.trades ?? [], [result?.trades])
  const equityCurve = result?.equityCurve
  const syminfo = useMemo(
    () => mergeSyminfo(marketSyminfo ?? null, result?.syminfo ?? null),
    [marketSyminfo, result?.syminfo]
  )
  const currency = syminfo?.currency || 'USD'
  const initialCapital = strategyProperties?.initialCapital ?? 0

  const formatNumber = (num: number, decimals = 2) => {
    if (!Number.isFinite(num)) return '--'
    return num.toLocaleString('en-US', {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    })
  }

  const formatCompact = (num: number) => {
    if (!Number.isFinite(num)) return '--'
    return new Intl.NumberFormat('en-US', {
      notation: 'compact',
      maximumFractionDigits: 2,
    }).format(num)
  }

  const formatPercent = (num: number) => {
    if (!Number.isFinite(num)) return '--'
    const sign = num >= 0 ? '+' : ''
    return `${sign}${num.toFixed(2)}%`
  }

  const normalizeTimeMs = useCallback((value?: number) => {
    if (!Number.isFinite(value) || (value ?? 0) <= 0) return null
    const num = Number(value)
    return num < 1_000_000_000_000 ? num * 1000 : num
  }, [])

  const formatDateTime = (time?: number) => {
    const ms = normalizeTimeMs(time)
    if (!ms) return '--'
    const date = new Date(ms)
    return new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(date)
  }

  const formatDateOnly = useCallback((time?: number) => {
    const ms = normalizeTimeMs(time)
    if (!ms) return '--'
    const date = new Date(ms)
    return new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    }).format(date)
  }, [normalizeTimeMs])

  const findBarIndexByTime = useCallback((series: OhlcvBar[], time?: number | null) => {
    if (!series.length || !Number.isFinite(time)) return null
    const target = Number(time)
    const first = series[0].time
    const last = series[series.length - 1].time
    if (target < first || target > last) return null
    let lo = 0
    let hi = series.length - 1
    while (lo <= hi) {
      const mid = Math.floor((lo + hi) / 2)
      const midTime = series[mid].time
      if (midTime === target) return mid
      if (midTime < target) {
        lo = mid + 1
      } else {
        hi = mid - 1
      }
    }
    return Math.max(0, Math.min(series.length - 1, hi))
  }, [])

  const buildTradeKey = useCallback((trade: (typeof trades)[number], index: number) => {
    if (trade.id) return `id:${trade.id}:${index}`
    return [
      trade.entryTime,
      trade.exitTime,
      trade.entryPrice,
      trade.exitPrice,
      trade.direction,
      trade.qty,
      index,
    ].join(':')
  }, [])

  const tradeRows = useMemo(() => {
    if (trades.length === 0) return []
    const items = trades.map((trade, index) => {
      const entryTimeMs = normalizeTimeMs(trade.entryTime)
      const exitTimeMs = normalizeTimeMs(trade.exitTime)
      const entryIndex = entryTimeMs !== null ? findBarIndexByTime(bars, entryTimeMs) : null
      const exitIndex = exitTimeMs !== null ? findBarIndexByTime(bars, exitTimeMs) : null
      const sortTime = exitTimeMs ?? entryTimeMs ?? 0
      const key = buildTradeKey(trade, index)
      return {
        key,
        trade,
        entryTimeMs,
        exitTimeMs,
        entryIndex,
        exitIndex,
        sortTime,
      }
    })
    const sortedAsc = items.slice().sort((a, b) => a.sortTime - b.sortTime)
    let cumulative = 0
    const cumulativeByKey = new Map<string, number>()
    sortedAsc.forEach((item) => {
      cumulative += item.trade.pnl || 0
      cumulativeByKey.set(item.key, cumulative)
    })
    return items.map((item) => ({
      ...item,
      cumulativePnl: cumulativeByKey.get(item.key) ?? 0,
    }))
  }, [trades, bars, buildTradeKey, findBarIndexByTime, normalizeTimeMs])

  const sortedTradeRows = useMemo(() => {
    return tradeRows.slice().sort((a, b) => b.sortTime - a.sortTime)
  }, [tradeRows])

  const rangeLabel = useMemo(() => {
    const firstTime = bars[0]?.time
    const lastTime = bars[bars.length - 1]?.time
    if (!firstTime || !lastTime) return '--'
    return `${formatDateOnly(firstTime)} - ${formatDateOnly(lastTime)}`
  }, [bars, formatDateOnly])

  const handleFocusTrade = useCallback(
    (entryIndex: number | null, exitIndex: number | null) => {
      if (!bars.length) return
      const anchorIndex = entryIndex ?? exitIndex
      if (anchorIndex === null) return
      const startIndex =
        entryIndex !== null && exitIndex !== null
          ? Math.min(entryIndex, exitIndex)
          : anchorIndex
      const endIndex =
        entryIndex !== null && exitIndex !== null
          ? Math.max(entryIndex, exitIndex)
          : anchorIndex
      const padding = Math.max(8, Math.round((endIndex - startIndex) * 0.2))
      const fromIndex = Math.max(0, startIndex - padding)
      const toIndex = Math.min(bars.length - 1, endIndex + padding)
      let minLow = Infinity
      let maxHigh = -Infinity
      for (let i = fromIndex; i <= toIndex; i += 1) {
        const bar = bars[i]
        if (bar.low < minLow) minLow = bar.low
        if (bar.high > maxHigh) maxHigh = bar.high
      }
      let priceRange: { min: number; max: number } | undefined
      if (Number.isFinite(minLow) && Number.isFinite(maxHigh) && minLow !== maxHigh) {
        const pad = (maxHigh - minLow) * 0.08
        priceRange = { min: minLow - pad, max: maxHigh + pad }
      }
      setChartViewRange({
        from: bars[fromIndex].time,
        to: bars[toIndex].time,
        fromIndex,
        toIndex,
        priceRange,
      })
    },
    [bars, setChartViewRange]
  )

  return (
    <div className="h-full flex flex-col bg-[hsl(var(--background))]">
      <div className="flex items-center border-b border-[hsl(var(--panel-border))] px-2 bg-[hsl(var(--panel-bg))]">
        <button
          onClick={() => setActiveTab('report')}
          className={`px-3 py-2 text-xs font-medium border-b-2 -mb-px ${
            activeTab === 'report'
              ? 'text-foreground border-primary'
              : 'text-muted-foreground border-transparent hover:text-foreground'
          }`}
        >
          Strategy Report
        </button>
        <button
          onClick={() => setActiveTab('trading')}
          className={`px-3 py-2 text-xs font-medium border-b-2 -mb-px ${
            activeTab === 'trading'
              ? 'text-foreground border-primary'
              : 'text-muted-foreground border-transparent hover:text-foreground'
          }`}
        >
          Trading Panel
        </button>
      </div>

      {activeTab === 'report' && (
        <div className="flex-1 flex flex-col min-h-0">
          <div className="flex items-center gap-4 px-3 py-1.5 border-b border-border bg-[hsl(var(--background))]">
            <div className="ml-auto flex items-center gap-3 text-xs text-muted-foreground">
              <div className="flex items-center gap-1.5">
                <Calendar size={14} />
                <span>{rangeLabel}</span>
              </div>
              <button className="h-7 w-7 rounded border border-border text-muted-foreground hover:text-foreground">
                <Download size={14} className="mx-auto" />
              </button>
            </div>
          </div>

          <div className="flex items-center gap-1 px-3 py-1 border-b border-border bg-[hsl(var(--background))]">
            <button
              onClick={() => setSubTab('metrics')}
              className={`px-2.5 py-1 text-xs rounded ${
                subTab === 'metrics'
                  ? 'bg-muted text-foreground'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              Metrics
            </button>
            <button
              onClick={() => setSubTab('trades')}
              className={`px-2.5 py-1 text-xs rounded ${
                subTab === 'trades'
                  ? 'bg-muted text-foreground'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              List of trades
            </button>
          </div>

          {subTab === 'metrics' && (
            <div className="flex-1 flex min-h-0 overflow-hidden">
              <div className="flex items-start gap-4 p-2 border-r border-border">
                <MetricCard
                  label="Total P&L"
                  value={metrics ? `${formatNumber(metrics.netProfit)} ${currency}` : '--'}
                  subValue={metrics ? formatPercent(metrics.netProfitPercent) : ''}
                  isPositive={metrics ? metrics.netProfit >= 0 : true}
                />
                <MetricCard
                  label="Max equity drawdown"
                  value={metrics ? `${formatNumber(metrics.maxDrawdown)} ${currency}` : '--'}
                  subValue={metrics ? formatPercent(-metrics.maxDrawdownPercent) : ''}
                  isPositive={false}
                />
                <MetricCard
                  label="Total trades"
                  value={metrics?.totalTrades?.toString() || '0'}
                />
                <MetricCard
                  label="Profitable trades"
                  value={metrics ? `${metrics.winRate.toFixed(1)}%` : '--'}
                  subValue={metrics ? `${metrics.winningTrades}/${metrics.totalTrades}` : ''}
                  isPositive={true}
                />
                <MetricCard
                  label="Profit factor"
                  value={metrics ? formatNumber(metrics.profitFactor) : '--'}
                />
              </div>

              <div className="flex-1 flex flex-col min-w-0 p-2">
                <div className="text-xs text-muted-foreground mb-1">Equity chart</div>
                {equityCurve && equityCurve.length > 0 ? (
                  <div className="flex-1 min-h-0">
                    <EquityCurveChart data={equityCurve} className="h-full" />
                  </div>
                ) : (
                  <div className="flex-1 flex items-center justify-center text-muted-foreground text-xs">
                    Run backtest to see equity chart
                  </div>
                )}
              </div>
            </div>
          )}

          {subTab === 'trades' && (
            <div className="flex-1 min-h-0 flex flex-col">
              {trades.length === 0 ? (
                <div className="flex items-center justify-center h-full text-muted-foreground text-xs">
                  No trades recorded
                </div>
              ) : (
                <>
                  <div className="px-2 pt-2">
                    <table className="w-full text-xs border-separate border-spacing-0">
                      <colgroup>
                        <col className="w-[70px]" />
                        <col className="w-[36px]" />
                        <col className="w-[80px]" />
                        <col className="w-[180px]" />
                        <col className="w-[200px]" />
                        <col className="w-[140px]" />
                        <col className="w-[160px]" />
                        <col className="w-[150px]" />
                        <col className="w-[170px]" />
                        <col className="w-[170px]" />
                        <col className="w-[170px]" />
                      </colgroup>
                      <thead>
                        <tr className="text-left text-muted-foreground border-b border-border">
                          <th className="py-2 font-normal">Trade #</th>
                          <th className="py-2 font-normal" />
                          <th className="py-2 font-normal">Type</th>
                          <th className="py-2 font-normal">Date and time</th>
                          <th className="py-2 font-normal">Signal</th>
                          <th className="py-2 font-normal">Price</th>
                          <th className="py-2 font-normal">Position size</th>
                          <th className="py-2 font-normal">Net P&L</th>
                          <th className="py-2 font-normal">Favorable excursion</th>
                          <th className="py-2 font-normal">Adverse excursion</th>
                          <th className="py-2 font-normal">Cumulative P&L</th>
                        </tr>
                      </thead>
                    </table>
                  </div>
                  <div className="flex-1 overflow-auto px-2 pb-2">
                    <table className="w-full text-xs border-separate border-spacing-0">
                      <colgroup>
                        <col className="w-[70px]" />
                        <col className="w-[36px]" />
                        <col className="w-[80px]" />
                        <col className="w-[180px]" />
                        <col className="w-[200px]" />
                        <col className="w-[140px]" />
                        <col className="w-[160px]" />
                        <col className="w-[150px]" />
                        <col className="w-[170px]" />
                        <col className="w-[170px]" />
                        <col className="w-[170px]" />
                      </colgroup>
                      {sortedTradeRows.slice(0, 200).map((item, index) => {
                    const trade = item.trade
                    const tradeNumber = sortedTradeRows.length - index
                    const direction = trade.direction || 'Long'
                    const isLong = direction.toLowerCase() !== 'short'
                    const entryPrice = trade.entryPrice || 0
                    const exitPrice = trade.exitPrice || 0
                    const entryIndex = item.entryIndex
                    const exitIndex = item.exitIndex
                    const startIndex =
                      entryIndex !== null && exitIndex !== null
                        ? Math.min(entryIndex, exitIndex)
                        : entryIndex ?? exitIndex
                    const endIndex =
                      entryIndex !== null && exitIndex !== null
                        ? Math.max(entryIndex, exitIndex)
                        : entryIndex ?? exitIndex
                    let mfe = null as number | null
                    let mae = null as number | null
                    if (
                      startIndex !== null &&
                      endIndex !== null &&
                      startIndex >= 0 &&
                      endIndex < bars.length &&
                      entryPrice > 0
                    ) {
                      let maxHigh = -Infinity
                      let minLow = Infinity
                      for (let i = startIndex; i <= endIndex; i += 1) {
                        const bar = bars[i]
                        if (bar.high > maxHigh) maxHigh = bar.high
                        if (bar.low < minLow) minLow = bar.low
                      }
                      if (Number.isFinite(maxHigh) && Number.isFinite(minLow)) {
                        if (isLong) {
                          mfe = Math.max(0, maxHigh - entryPrice)
                          mae = Math.max(0, entryPrice - minLow)
                        } else {
                          mfe = Math.max(0, entryPrice - minLow)
                          mae = Math.max(0, maxHigh - entryPrice)
                        }
                      }
                    }
                    const pnl = trade.pnl || 0
                    const pnlPercent = initialCapital > 0 ? (pnl / initialCapital) * 100 : NaN
                    const cumulative = item.cumulativePnl || 0
                    const cumulativePercent =
                      initialCapital > 0 ? (cumulative / initialCapital) * 100 : NaN
                    const positionValue =
                      Number.isFinite(trade.qty) && Number.isFinite(entryPrice)
                        ? trade.qty * entryPrice
                        : NaN

                        return (
                          <tbody key={item.key} className="group">
                        <tr className="border-t border-border text-foreground group">
                          <td rowSpan={2} className="align-top pt-3 text-foreground">
                            <div className="flex flex-col gap-1">
                              <span className="text-sm">{tradeNumber}</span>
                              <span
                                className={
                                  isLong
                                    ? 'text-[hsl(var(--tv-green))]'
                                    : 'text-[hsl(var(--tv-red))]'
                                }
                              >
                                {direction}
                              </span>
                            </div>
                          </td>
                          <td className="pt-3">
                            <button
                              type="button"
                              aria-label="Show exit on chart"
                              className="h-6 w-6 rounded-full border border-border text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 hover:text-foreground"
                              onClick={() => handleFocusTrade(null, exitIndex)}
                            >
                              <Crosshair size={14} className="mx-auto" />
                            </button>
                          </td>
                          <td className="pt-3 text-foreground">Exit</td>
                          <td className="pt-3">{formatDateTime(trade.exitTime)}</td>
                          <td className="pt-3 text-foreground">Close entry(s) order...</td>
                          <td className="pt-3">
                            <span className="text-foreground">{formatNumber(exitPrice)}</span>
                            <span className="ml-1 text-[10px] text-muted-foreground">
                              {currency}
                            </span>
                          </td>
                          <td rowSpan={2} className="align-top pt-3">
                            <div className="flex flex-col gap-1">
                              <span className="text-foreground">
                                {Number.isFinite(trade.qty) ? formatNumber(trade.qty, 0) : '--'}
                              </span>
                              <span className="text-[11px] text-muted-foreground">
                                {formatCompact(positionValue)} {currency}
                              </span>
                            </div>
                          </td>
                          <td rowSpan={2} className="align-top pt-3">
                            <div className="flex flex-col gap-1">
                              <span
                                className={
                                  pnl >= 0
                                    ? 'text-[hsl(var(--tv-green))]'
                                    : 'text-[hsl(var(--tv-red))]'
                                }
                              >
                                {formatNumber(pnl)} {currency}
                              </span>
                              <span className="text-[11px] text-muted-foreground">
                                {formatPercent(pnlPercent)}
                              </span>
                            </div>
                          </td>
                          <td rowSpan={2} className="align-top pt-3">
                            <div className="flex flex-col gap-1">
                              <span className="text-foreground">
                                {mfe === null ? '--' : `${formatNumber(mfe)} ${currency}`}
                              </span>
                              <span className="text-[11px] text-muted-foreground">
                                {mfe === null || entryPrice <= 0
                                  ? '--'
                                  : `${((mfe / entryPrice) * 100).toFixed(2)}%`}
                              </span>
                            </div>
                          </td>
                          <td rowSpan={2} className="align-top pt-3">
                            <div className="flex flex-col gap-1">
                              <span className="text-foreground">
                                {mae === null ? '--' : `-${formatNumber(mae)} ${currency}`}
                              </span>
                              <span className="text-[11px] text-muted-foreground">
                                {mae === null || entryPrice <= 0
                                  ? '--'
                                  : `-${((mae / entryPrice) * 100).toFixed(2)}%`}
                              </span>
                            </div>
                          </td>
                          <td rowSpan={2} className="align-top pt-3">
                            <div className="flex flex-col gap-1">
                              <span className="text-foreground">
                                {formatNumber(cumulative)} {currency}
                              </span>
                              <span className="text-[11px] text-muted-foreground">
                                {formatPercent(cumulativePercent)}
                              </span>
                            </div>
                          </td>
                        </tr>
                        <tr className="text-foreground group">
                          <td className="pb-3">
                            <button
                              type="button"
                              aria-label="Show entry on chart"
                              className="h-6 w-6 rounded-full border border-border text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 hover:text-foreground"
                              onClick={() => handleFocusTrade(entryIndex, null)}
                            >
                              <Crosshair size={14} className="mx-auto" />
                            </button>
                          </td>
                          <td className="pb-3 text-foreground">Entry</td>
                          <td className="pb-3">{formatDateTime(trade.entryTime)}</td>
                          <td className="pb-3 text-foreground">{direction}</td>
                          <td className="pb-3">
                            <span className="text-foreground">{formatNumber(entryPrice)}</span>
                            <span className="ml-1 text-[10px] text-muted-foreground">
                              {currency}
                            </span>
                          </td>
                        </tr>
                          </tbody>
                        )
                      })}
                    </table>
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      )}

      {activeTab === 'trading' && (
        <div className="flex-1 flex items-center justify-center text-muted-foreground text-xs">
          Trading Panel - Coming Soon
        </div>
      )}
    </div>
  )
}

interface MetricCardProps {
  label: string
  value: string
  subValue?: string
  isPositive?: boolean
}

function MetricCard({ label, value, subValue, isPositive }: MetricCardProps) {
  const valueColor =
    isPositive === undefined
      ? 'text-foreground'
      : isPositive
        ? 'text-[hsl(var(--tv-green))]'
        : 'text-[hsl(var(--tv-red))]'

  return (
    <div className="flex flex-col gap-0.5">
      <div className="flex items-center gap-1 text-muted-foreground text-xs">
        {label}
        <Info size={12} className="opacity-50" />
      </div>
      <div className={`text-base font-medium ${valueColor}`}>
        {value}
        {subValue && <span className="text-xs ml-1 opacity-80">{subValue}</span>}
      </div>
    </div>
  )
}
