import { useMemo } from 'react'
import { useAppStore } from '../store/appStore'
import { shallow } from 'zustand/shallow'
import { formatPriceValue, resolveMainPriceFormat } from './chartCanvas/priceFormat'
import { mergeSyminfo } from '../lib/syminfo'

const WATCHLIST = ['BTCUSDT', 'ETHUSDT', 'BNBUSDT', 'SOLUSDT']

export default function WatchlistPanel() {
  const { symbol, setSymbol, bars, marketSyminfo, result } = useAppStore(
    (state) => ({
      symbol: state.symbol,
      setSymbol: state.setSymbol,
      bars: state.bars,
      marketSyminfo: state.marketSyminfo,
      result: state.result,
    }),
    shallow
  )

  const lastClose = useMemo(() => {
    if (bars.length === 0) return null
    return bars[bars.length - 1].close
  }, [bars])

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

  return (
    <div className="w-64 border-l border-border bg-background flex flex-col">
      <div className="px-3 py-2 text-xs uppercase tracking-wide text-muted-foreground border-b border-border">
        Watchlist
      </div>
      <div className="flex-1 overflow-auto">
        {WATCHLIST.map((item) => {
          const active = item === symbol
          const price = active && lastClose != null ? formatPrice(lastClose) : '--'
          return (
            <button
              key={item}
              onClick={() => setSymbol(item)}
              className={`w-full flex items-center justify-between px-3 py-2 text-sm ${
                active ? 'bg-secondary text-foreground' : 'text-muted-foreground hover:bg-secondary/60'
              }`}
            >
              <span>{item}</span>
              <span className="text-xs">{price}</span>
            </button>
          )}
        )}
      </div>
    </div>
  )
}
