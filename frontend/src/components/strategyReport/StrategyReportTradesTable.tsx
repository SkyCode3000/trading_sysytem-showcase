import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Crosshair } from 'lucide-react'
import type { BacktestResult, OhlcvBar } from '../../store/appStore'
import { formatNumber, formatSignedNumber, formatSignedPercent } from './reportShared'

const DATE_TIME_FORMATTER = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
})
const COMPACT_NUMBER_FORMATTER = new Intl.NumberFormat('en-US', {
  notation: 'compact',
  maximumFractionDigits: 2,
})

type Trade = BacktestResult['trades'][number]

const normalizeTimeMs = (value?: number | null) => {
  if (!Number.isFinite(value) || (value ?? 0) <= 0) return null
  const next = Number(value)
  return next < 1_000_000_000_000 ? next * 1000 : next
}

const formatDateTime = (time?: number | null) => {
  const normalized = normalizeTimeMs(time)
  return normalized ? DATE_TIME_FORMATTER.format(new Date(normalized)) : '--'
}

const formatCompact = (value: number) => COMPACT_NUMBER_FORMATTER.format(value)

const findBarIndexByTime = (series: OhlcvBar[], time?: number | null) => {
  if (!series.length || !Number.isFinite(time)) return null
  const target = Number(time)
  if (target < series[0].time || target > series[series.length - 1].time) return null
  let lo = 0
  let hi = series.length - 1
  while (lo <= hi) {
    const mid = Math.floor((lo + hi) / 2)
    const midTime = series[mid].time
    if (midTime === target) return mid
    if (midTime < target) lo = mid + 1
    else hi = mid - 1
  }
  return Math.max(0, Math.min(series.length - 1, hi))
}

export default function StrategyReportTradesTable({
  bars,
  baseCapital,
  currency,
  onFocusTrade,
  rangeLabel,
  trades,
}: {
  bars: OhlcvBar[]
  baseCapital: number
  currency: string
  onFocusTrade: (entryIndex: number | null, exitIndex: number | null) => void
  rangeLabel: string
  trades: Trade[]
}) {
  const listRef = useRef<HTMLDivElement>(null)
  const rowHeightRef = useRef(72)
  const [scrollTop, setScrollTop] = useState(0)
  const [viewportHeight, setViewportHeight] = useState(0)
  const [rowHeight, setRowHeight] = useState(rowHeightRef.current)

  const tradeRows = useMemo(() => {
    const items = trades.map((trade, index) => {
      const entryTimeMs = normalizeTimeMs(trade.entryTime)
      const exitTimeMs = normalizeTimeMs(trade.exitTime)
      const entryIndex = entryTimeMs !== null ? findBarIndexByTime(bars, entryTimeMs) : null
      const exitIndex = exitTimeMs !== null ? findBarIndexByTime(bars, exitTimeMs) : null
      const sortTime = exitTimeMs ?? entryTimeMs ?? 0
      const key = trade.id || `${trade.entryTime}:${trade.exitTime}:${trade.entryPrice}:${index}`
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
      const qtyAbs = Math.abs(trade.qty || 0)
      if (Number.isFinite(trade.maxRunup) && trade.maxRunup > 0) {
        mfe = trade.maxRunup
      }
      if (Number.isFinite(trade.maxDrawdown) && trade.maxDrawdown > 0) {
        mae = trade.maxDrawdown
      }
      if (
        (mfe === null || mae === null) &&
        tradeStartIndex !== null &&
        tradeEndIndex !== null &&
        tradeStartIndex >= 0 &&
        tradeEndIndex < bars.length &&
        trade.entryPrice > 0
      ) {
        let maxHigh = -Infinity
        let minLow = Infinity
        for (let position = tradeStartIndex; position <= tradeEndIndex; position += 1) {
          const bar = bars[position]
          if (bar.high > maxHigh) maxHigh = bar.high
          if (bar.low < minLow) minLow = bar.low
        }
        const isLong = (trade.direction || 'Long').toLowerCase() !== 'short'
        if (mfe === null) {
          const favorablePriceDelta = isLong
            ? Math.max(0, maxHigh - trade.entryPrice)
            : Math.max(0, trade.entryPrice - minLow)
          mfe = favorablePriceDelta * qtyAbs
        }
        if (mae === null) {
          const adversePriceDelta = isLong
            ? Math.max(0, trade.entryPrice - minLow)
            : Math.max(0, maxHigh - trade.entryPrice)
          mae = adversePriceDelta * qtyAbs
        }
      }
      return {
        key,
        trade,
        entryIndex,
        exitIndex,
        mfe,
        mae,
        sortTime,
      }
    })

    const ascending = items.slice().sort((left, right) => left.sortTime - right.sortTime)
    let cumulative = 0
    const cumulativeByKey = new Map<string, number>()
    ascending.forEach((item) => {
      cumulative += item.trade.pnl || 0
      cumulativeByKey.set(item.key, cumulative)
    })

    return items
      .map((item) => ({
        ...item,
        cumulativePnl: cumulativeByKey.get(item.key) ?? 0,
      }))
      .sort((left, right) => right.sortTime - left.sortTime)
  }, [bars, trades])

  useEffect(() => {
    const element = listRef.current
    if (!element) return
    const syncViewport = () => {
      setViewportHeight(element.clientHeight)
      setScrollTop(element.scrollTop)
    }
    syncViewport()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(syncViewport)
    observer.observe(element)
    return () => observer.disconnect()
  }, [tradeRows.length])

  const measureRowRef = useCallback((node: HTMLTableSectionElement | null) => {
    if (!node) return
    const nextHeight = node.getBoundingClientRect().height
    if (!Number.isFinite(nextHeight) || nextHeight <= 0) return
    if (Math.abs(nextHeight - rowHeightRef.current) < 1) return
    rowHeightRef.current = nextHeight
    setRowHeight(nextHeight)
  }, [])

  if (tradeRows.length === 0) {
    return (
      <div className="flex h-full items-center justify-center rounded-[18px] border border-dashed border-border/80 bg-[hsl(var(--surface-soft)/0.24)] text-muted-foreground">
        No trades recorded for the selected range.
      </div>
    )
  }

  const safeRowHeight = rowHeight > 0 ? rowHeight : rowHeightRef.current
  const overscan = 6
  const totalRows = tradeRows.length
  const totalHeight = totalRows * safeRowHeight
  const startIndex = Math.max(0, Math.floor(scrollTop / safeRowHeight) - overscan)
  const endIndex = Math.min(
    totalRows,
    Math.ceil((scrollTop + viewportHeight) / safeRowHeight) + overscan
  )
  const visibleTradeRows = tradeRows.slice(startIndex, endIndex)
  const topPadding = startIndex * safeRowHeight
  const bottomPadding = Math.max(0, totalHeight - topPadding - visibleTradeRows.length * safeRowHeight)

  return (
    <div className="flex h-full flex-col overflow-hidden rounded-[18px] border border-border/70 bg-[hsl(var(--surface-soft)/0.16)]">
      <div className="border-b border-border/60 px-4 py-2.5 text-[12px] text-muted-foreground">
        Showing {tradeRows.length} trades for {rangeLabel}
      </div>
      <div className="px-3">
        <table className="w-full table-fixed text-[11px]">
          <colgroup>
            <col className="w-[72px]" />
            <col className="w-[42px]" />
            <col className="w-[84px]" />
            <col className="w-[186px]" />
            <col className="w-[180px]" />
            <col className="w-[128px]" />
            <col className="w-[140px]" />
            <col className="w-[150px]" />
            <col className="w-[160px]" />
            <col className="w-[160px]" />
            <col className="w-[160px]" />
          </colgroup>
          <thead>
            <tr className="border-y border-border/70 text-left text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
              <th className="py-2.5 font-medium">Trade #</th>
              <th className="py-2.5 font-medium" />
              <th className="py-2.5 font-medium">Type</th>
              <th className="py-2.5 font-medium">Date and time</th>
              <th className="py-2.5 font-medium">Signal</th>
              <th className="py-2.5 font-medium">Price</th>
              <th className="py-2.5 font-medium">Position size</th>
              <th className="py-2.5 font-medium">Net P&L</th>
              <th className="py-2.5 font-medium">Favorable excursion</th>
              <th className="py-2.5 font-medium">Adverse excursion</th>
              <th className="py-2.5 font-medium">Cumulative P&L</th>
            </tr>
          </thead>
        </table>
      </div>

      <div
        className="min-h-0 flex-1 overflow-auto px-3 pb-3"
        ref={listRef}
        onScroll={(event) => setScrollTop(event.currentTarget.scrollTop)}
      >
        <table className="w-full table-fixed text-[11px]">
          <colgroup>
            <col className="w-[72px]" />
            <col className="w-[42px]" />
            <col className="w-[84px]" />
            <col className="w-[186px]" />
            <col className="w-[180px]" />
            <col className="w-[128px]" />
            <col className="w-[140px]" />
            <col className="w-[150px]" />
            <col className="w-[160px]" />
            <col className="w-[160px]" />
            <col className="w-[160px]" />
          </colgroup>

          {topPadding > 0 ? (
            <tbody aria-hidden="true">
              <tr>
                <td colSpan={11} style={{ height: topPadding }} className="p-0" />
              </tr>
            </tbody>
          ) : null}

          {visibleTradeRows.map((item, index) => {
            const trade = item.trade
            const tradeNumber = totalRows - (startIndex + index)
            const isLong = (trade.direction || 'Long').toLowerCase() !== 'short'
            const positionValue =
              Number.isFinite(trade.qty) && Number.isFinite(trade.entryPrice)
                ? Math.abs(trade.qty * trade.entryPrice)
                : NaN
            const pnlPercent = positionValue > 0 ? (trade.pnl / positionValue) * 100 : NaN
            const cumulativePercent = baseCapital > 0 ? (item.cumulativePnl / baseCapital) * 100 : NaN
            const favorablePercent =
              Number.isFinite(trade.maxRunupPercent) && trade.maxRunupPercent > 0
                ? trade.maxRunupPercent
                : item.mfe !== null && positionValue > 0
                  ? (item.mfe / positionValue) * 100
                  : NaN
            const adversePercent =
              Number.isFinite(trade.maxDrawdownPercent) && trade.maxDrawdownPercent > 0
                ? -trade.maxDrawdownPercent
                : item.mae !== null && positionValue > 0
                  ? -((item.mae / positionValue) * 100)
                  : NaN
            const exitSignal = trade.exitComment || trade.exitId || 'Close entry(s) order'
            const entrySignal = trade.entryComment || trade.entryId || trade.direction || 'Long'

            return (
              <tbody key={item.key} ref={index === 0 ? measureRowRef : undefined}>
                <tr className="border-t border-border/60 align-top">
                  <td rowSpan={2} className="py-3">
                    <div className="flex flex-col gap-1">
                      <span className="text-sm text-foreground">{tradeNumber}</span>
                      <span className={isLong ? 'text-[hsl(var(--tv-green))]' : 'text-[hsl(var(--tv-red))]'}>
                        {trade.direction || 'Long'}
                      </span>
                    </div>
                  </td>
                  <td className="pt-3">
                    <FocusButton label="Show exit on chart" onClick={() => onFocusTrade(null, item.exitIndex)} />
                  </td>
                  <td className="pt-3 text-foreground">Exit</td>
                  <td className="pt-3 text-muted-foreground">{formatDateTime(trade.exitTime)}</td>
                  <td className="pt-3 text-foreground">{exitSignal}</td>
                  <td className="pt-3 text-foreground">
                    {formatNumber(trade.exitPrice)} <span className="text-[10px] text-muted-foreground">{currency}</span>
                  </td>
                  <td rowSpan={2} className="py-3">
                    <div className="flex flex-col gap-1">
                      <span className="text-foreground">
                        {Number.isFinite(trade.qty) ? formatNumber(trade.qty, 0) : '--'}
                      </span>
                      <span className="text-[11px] text-muted-foreground">
                        {Number.isFinite(positionValue) ? formatCompact(positionValue) : '--'} {currency}
                      </span>
                    </div>
                  </td>
                  <td rowSpan={2} className="py-3">
                    <div className="flex flex-col gap-1">
                      <span className={trade.pnl >= 0 ? 'text-[hsl(var(--tv-green))]' : 'text-[hsl(var(--tv-red))]'}>
                        {formatSignedNumber(trade.pnl)} {currency}
                      </span>
                      <span className="text-[11px] text-muted-foreground">{formatSignedPercent(pnlPercent)}</span>
                    </div>
                  </td>
                  <td rowSpan={2} className="py-3">
                    <div className="flex flex-col gap-1">
                      <span className="text-foreground">
                        {item.mfe === null ? '--' : `${formatNumber(item.mfe)} ${currency}`}
                      </span>
                      <span className="text-[11px] text-muted-foreground">
                        {Number.isFinite(favorablePercent) ? `${favorablePercent.toFixed(2)}%` : '--'}
                      </span>
                    </div>
                  </td>
                  <td rowSpan={2} className="py-3">
                    <div className="flex flex-col gap-1">
                      <span className="text-foreground">
                        {item.mae === null ? '--' : `-${formatNumber(item.mae)} ${currency}`}
                      </span>
                      <span className="text-[11px] text-muted-foreground">
                        {Number.isFinite(adversePercent) ? `${adversePercent.toFixed(2)}%` : '--'}
                      </span>
                    </div>
                  </td>
                  <td rowSpan={2} className="py-3">
                    <div className="flex flex-col gap-1">
                      <span className="text-foreground">
                        {formatSignedNumber(item.cumulativePnl)} {currency}
                      </span>
                      <span className="text-[11px] text-muted-foreground">{formatSignedPercent(cumulativePercent)}</span>
                    </div>
                  </td>
                </tr>
                <tr className="border-b border-border/40">
                  <td className="pb-3">
                    <FocusButton label="Show entry on chart" onClick={() => onFocusTrade(item.entryIndex, null)} />
                  </td>
                  <td className="pb-3 text-foreground">Entry</td>
                  <td className="pb-3 text-muted-foreground">{formatDateTime(trade.entryTime)}</td>
                  <td className="pb-3 text-foreground">{entrySignal}</td>
                  <td className="pb-3 text-foreground">
                    {formatNumber(trade.entryPrice)} <span className="text-[10px] text-muted-foreground">{currency}</span>
                  </td>
                </tr>
              </tbody>
            )
          })}

          {bottomPadding > 0 ? (
            <tbody aria-hidden="true">
              <tr>
                <td colSpan={11} style={{ height: bottomPadding }} className="p-0" />
              </tr>
            </tbody>
          ) : null}
        </table>
      </div>
    </div>
  )
}

function FocusButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className="inline-flex h-6 w-6 items-center justify-center rounded-[9px] border border-border/70 text-muted-foreground transition hover:border-primary/28 hover:text-foreground"
    >
      <Crosshair size={13} />
    </button>
  )
}
