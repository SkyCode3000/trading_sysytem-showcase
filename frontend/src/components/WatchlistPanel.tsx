import { useMemo } from 'react'
import { shallow } from 'zustand/shallow'
import { mergeSyminfo } from '../lib/syminfo'
import { useAppStore } from '../store/appStore'
import { formatPriceValue, resolveMainPriceFormat } from './chartCanvas/priceFormat'
import Button from './ui/Button'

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
  const mainPriceFormat = useMemo(() => resolveMainPriceFormat(syminfo, bars), [syminfo, bars])
  const formatPrice = useMemo(
    () => (value: number) => formatPriceValue(value, mainPriceFormat),
    [mainPriceFormat]
  )

  return (
    <div className="shell-panel-soft h-full w-full overflow-hidden rounded-[28px]">
      <div className="border-b border-border/70 px-4 py-4">
        <div className="section-kicker">Market focus</div>
        <div className="mt-1 text-lg font-semibold text-foreground">Watchlist</div>
        <div className="mt-2 text-xs text-muted-foreground">
          Jump between high-interest markets while reviewing bots.
        </div>
      </div>
      <div className="flex-1 overflow-auto p-3">
        {WATCHLIST.map((item) => {
          const active = item === symbol
          const price = active && lastClose != null ? formatPrice(lastClose) : '--'
          return (
            <Button
              key={item}
              onClick={() => setSymbol(item)}
              variant={active ? 'secondary' : 'ghost'}
              size="md"
              className={`mb-2 w-full justify-between rounded-2xl px-4 py-3 ${active ? 'border-primary/25 bg-primary/10 text-foreground' : ''}`}
            >
              <span className="font-medium">{item}</span>
              <span className="text-xs text-muted-foreground">{price}</span>
            </Button>
          )
        })}
      </div>
    </div>
  )
}
