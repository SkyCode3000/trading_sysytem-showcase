import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Crosshair } from 'lucide-react'
import type { OhlcvBar } from '../../store/appStore'
import { formatNumber, formatSignedNumber, formatSignedPercent, metricTone, toneClassName } from './reportShared'
import {
  buildTradeRowMetrics,
  buildTradeRows,
  formatCompactNumber,
  formatTradeQuantity,
  formatTradeDateTime,
  type Trade,
  type TradeRowsBarIndexContext,
} from './tradesTableModel'

const formatOptionalPrice = (value: number, currency: string) =>
  Number.isFinite(value) ? (
    <>
      {formatNumber(value)} <span className="text-[10px] text-muted-foreground">{currency}</span>
    </>
  ) : (
    <span className="text-muted-foreground">--</span>
  )

export default function StrategyReportTradesTable({
  bars,
  baseCapital,
  currency,
  onFocusTrade,
  rangeLabel,
  resultBarIndexContext,
  trades,
}: {
  bars: OhlcvBar[]
  baseCapital: number
  currency: string
  onFocusTrade: (entryIndex: number | null, exitIndex: number | null) => void
  rangeLabel: string
  resultBarIndexContext?: TradeRowsBarIndexContext
  trades: Trade[]
}) {
  const listRef = useRef<HTMLDivElement>(null)
  const rowHeightRef = useRef(72)
  const [scrollTop, setScrollTop] = useState(0)
  const [viewportHeight, setViewportHeight] = useState(0)
  const [rowHeight, setRowHeight] = useState(rowHeightRef.current)

  const tradeRows = useMemo(
    () => buildTradeRows(bars, trades, resultBarIndexContext),
    [bars, resultBarIndexContext, trades]
  )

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
            const {
              closed,
              isLong,
              positionValue,
              pnlPercent,
              cumulativePercent,
              favorablePercent,
              adversePercent,
              exitSignal,
              entrySignal,
            } = buildTradeRowMetrics(item, baseCapital)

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
                    {closed && item.exitIndex !== null ? (
                      <FocusButton label="Show exit on chart" onClick={() => onFocusTrade(null, item.exitIndex)} />
                    ) : (
                      <span className="block h-6 w-6" />
                    )}
                  </td>
                  <td className="pt-3 text-foreground">{closed ? 'Exit' : 'Open'}</td>
                  <td className="pt-3 text-muted-foreground">{closed ? formatTradeDateTime(trade.exitTime) : '--'}</td>
                  <td className="pt-3 text-foreground">{exitSignal}</td>
                  <td className="pt-3 text-foreground">{closed ? formatOptionalPrice(trade.exitPrice, currency) : '--'}</td>
                  <td rowSpan={2} className="py-3">
                    <div className="flex flex-col gap-1">
                      <span className="text-foreground">
                        {formatTradeQuantity(trade.qty) ?? '--'}
                      </span>
                      <span className="text-[11px] text-muted-foreground">
                        {Number.isFinite(positionValue) ? formatCompactNumber(positionValue) : '--'} {currency}
                      </span>
                    </div>
                  </td>
                  <td rowSpan={2} className="py-3">
                    <div className="flex flex-col gap-1">
                      <span className={toneClassName[metricTone(trade.pnl)]}>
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
                      <span className={toneClassName[metricTone(item.cumulativePnl)]}>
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
                  <td className="pb-3 text-muted-foreground">{formatTradeDateTime(trade.entryTime)}</td>
                  <td className="pb-3 text-foreground">{entrySignal}</td>
                  <td className="pb-3 text-foreground">{formatOptionalPrice(trade.entryPrice, currency)}</td>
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
