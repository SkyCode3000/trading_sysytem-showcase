import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useAppStore } from '../store/appStore'
import { shallow } from 'zustand/shallow'
import { Calendar, Crosshair, Info } from 'lucide-react'
import { mergeSyminfo } from '../lib/syminfo'
import type { OhlcvBar } from '../store/appStore'
import EquityCurveChart from './EquityCurveChart'

export default function StrategyReportPanel() {
  const [subTab, setSubTab] = useState<'overview' | 'trades'>('overview')
  const listRef = useRef<HTMLDivElement>(null)
  const rowHeightRef = useRef(72)
  const [scrollTop, setScrollTop] = useState(0)
  const [viewportHeight, setViewportHeight] = useState(0)
  const [rowHeight, setRowHeight] = useState(rowHeightRef.current)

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
  const totalRows = sortedTradeRows.length
  const overscan = 6
  const safeRowHeight = rowHeight > 0 ? rowHeight : rowHeightRef.current
  const totalHeight = totalRows * safeRowHeight
  const startIndex = Math.max(0, Math.floor(scrollTop / safeRowHeight) - overscan)
  const endIndex = Math.min(
    totalRows,
    Math.ceil((scrollTop + viewportHeight) / safeRowHeight) + overscan
  )
  const visibleTradeRows = sortedTradeRows.slice(startIndex, endIndex)
  const topPadding = startIndex * safeRowHeight
  const bottomPadding = Math.max(
    0,
    totalHeight - topPadding - visibleTradeRows.length * safeRowHeight
  )

  const rangeLabel = useMemo(() => {
    const firstTime = bars[0]?.time
    const lastTime = bars[bars.length - 1]?.time
    if (!firstTime || !lastTime) return '--'
    return `${formatDateOnly(firstTime)} - ${formatDateOnly(lastTime)}`
  }, [bars, formatDateOnly])
  const reportNote = result
    ? 'Backtest snapshot. Run Compile to refresh after loading more history.'
    : 'Run a backtest to generate the report.'
  const hasOverviewData = Boolean(metrics || (equityCurve && equityCurve.length > 0))

  useEffect(() => {
    if (subTab !== 'trades') return
    const element = listRef.current
    if (!element) return
    const updateHeight = () => {
      setViewportHeight(element.clientHeight)
      setScrollTop(element.scrollTop)
    }
    updateHeight()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => updateHeight())
    observer.observe(element)
    return () => observer.disconnect()
  }, [subTab, sortedTradeRows.length])

  const measureRowRef = useCallback((node: HTMLTableSectionElement | null) => {
    if (!node) return
    const height = node.getBoundingClientRect().height
    if (!Number.isFinite(height) || height <= 0) return
    if (Math.abs(height - rowHeightRef.current) < 1) return
    rowHeightRef.current = height
    setRowHeight(height)
  }, [])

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
    <div className="h-full flex flex-col bg-transparent">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border/70 bg-[linear-gradient(180deg,hsl(var(--surface-soft)/0.72),transparent)] px-4 py-4">
        <div className="flex flex-col">
          <span className="section-kicker">Performance review</span>
          <span className="mt-1 text-xl font-semibold text-foreground">Strategy Report</span>
          <span className="mt-2 text-[12px] text-muted-foreground">{reportNote}</span>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <div className="surface-chip">
            <Calendar size={14} />
            <strong>{rangeLabel}</strong>
          </div>
          <div className="surface-chip">
            <strong>{trades.length}</strong> trades
          </div>
        </div>
      </div>

      <div className="flex items-center gap-2 border-b border-border/70 px-4 py-3">
        <button
          onClick={() => setSubTab('overview')}
          className={`rounded-full border px-3 py-2 text-xs font-medium transition-all ${
            subTab === 'overview'
              ? 'border-primary/35 bg-primary/12 text-primary'
              : 'border-border/80 bg-[hsl(var(--surface-soft)/0.5)] text-muted-foreground hover:text-foreground'
          }`}
        >
          Overview
        </button>
        <button
          onClick={() => setSubTab('trades')}
          className={`rounded-full border px-3 py-2 text-xs font-medium transition-all ${
            subTab === 'trades'
              ? 'border-primary/35 bg-primary/12 text-primary'
              : 'border-border/80 bg-[hsl(var(--surface-soft)/0.5)] text-muted-foreground hover:text-foreground'
          }`}
        >
          Trades
        </button>
      </div>

      {subTab === 'overview' && (
        <div className="flex-1 flex min-h-0 overflow-hidden flex-col">
          {!hasOverviewData ? (
            <div className="flex-1 flex items-center justify-center text-muted-foreground text-xs">
              Run a backtest to populate the report.
            </div>
          ) : (
            <>
              <div className="grid gap-3 border-b border-border/70 p-4 md:grid-cols-2 xl:grid-cols-5">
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

              <div className="flex-1 flex flex-col min-w-0 p-4">
                <div className="mb-2 text-xs font-medium uppercase tracking-[0.2em] text-muted-foreground">Equity chart</div>
                {equityCurve && equityCurve.length > 0 ? (
                  <div className="shell-panel-soft flex-1 min-h-0 overflow-hidden rounded-[22px] p-3">
                    <EquityCurveChart data={equityCurve} className="h-full" />
                  </div>
                ) : (
                  <div className="flex-1 flex items-center justify-center text-muted-foreground text-xs">
                    Run backtest to see equity chart
                  </div>
                )}
              </div>
            </>
          )}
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
              <div
                className="flex-1 overflow-auto px-2 pb-2"
                ref={listRef}
                onScroll={(event) => setScrollTop(event.currentTarget.scrollTop)}
              >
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
                  {topPadding > 0 && (
                    <tbody aria-hidden="true">
                      <tr>
                        <td colSpan={11} style={{ height: topPadding }} className="p-0 border-0" />
                      </tr>
                    </tbody>
                  )}
                  {visibleTradeRows.map((item, index) => {
                    const trade = item.trade
                    const globalIndex = startIndex + index
                    const tradeNumber = totalRows - globalIndex
                    const direction = trade.direction || 'Long'
                    const isLong = direction.toLowerCase() !== 'short'
                    const entryPrice = trade.entryPrice || 0
                    const exitPrice = trade.exitPrice || 0
                    const entryIndex = item.entryIndex
                    const exitIndex = item.exitIndex
                    const tradeStartIndex =
                      entryIndex !== null && exitIndex !== null
                        ? Math.min(entryIndex, exitIndex)
                        : entryIndex ?? exitIndex
                    const tradeEndIndex =
                      entryIndex !== null && exitIndex !== null
                        ? Math.max(entryIndex, exitIndex)
                        : entryIndex ?? exitIndex
                    let mfe = null as number | null
                    let mae = null as number | null
                    if (
                      tradeStartIndex !== null &&
                      tradeEndIndex !== null &&
                      tradeStartIndex >= 0 &&
                      tradeEndIndex < bars.length &&
                      entryPrice > 0
                    ) {
                      let maxHigh = -Infinity
                      let minLow = Infinity
                      for (let i = tradeStartIndex; i <= tradeEndIndex; i += 1) {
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
                      <tbody
                        key={item.key}
                        className="group"
                        ref={index === 0 ? measureRowRef : undefined}
                      >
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
                  {bottomPadding > 0 && (
                    <tbody aria-hidden="true">
                      <tr>
                        <td
                          colSpan={11}
                          style={{ height: bottomPadding }}
                          className="p-0 border-0"
                        />
                      </tr>
                    </tbody>
                  )}
                </table>
              </div>
            </>
          )}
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
    <div className="shell-panel-soft rounded-[20px] p-4">
      <div className="flex items-center gap-1 text-muted-foreground text-xs uppercase tracking-[0.18em]">
        {label}
        <Info size={12} className="opacity-50" />
      </div>
      <div className={`mt-3 text-lg font-semibold ${valueColor}`}>
        {value}
        {subValue && <span className="text-xs ml-1 opacity-80">{subValue}</span>}
      </div>
    </div>
  )
}
