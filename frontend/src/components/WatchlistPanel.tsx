import { useMemo } from 'react'
import { useAppStore } from '../store/appStore'

const WATCHLIST = ['BTCUSDT', 'ETHUSDT', 'BNBUSDT', 'SOLUSDT']

export default function WatchlistPanel() {
  const { symbol, setSymbol, bars } = useAppStore()

  const lastClose = useMemo(() => {
    if (bars.length === 0) return null
    return bars[bars.length - 1].close
  }, [bars])

  return (
    <div className="w-64 border-l border-border bg-background flex flex-col">
      <div className="px-3 py-2 text-xs uppercase tracking-wide text-muted-foreground border-b border-border">
        Watchlist
      </div>
      <div className="flex-1 overflow-auto">
        {WATCHLIST.map((item) => {
          const active = item === symbol
          const price = active && lastClose != null ? lastClose.toFixed(2) : '--'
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
