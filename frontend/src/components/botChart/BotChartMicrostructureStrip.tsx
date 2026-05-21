import type { SymbolMarketStat } from '../../lib/api'
import { cn } from '../../lib/cn'
import { buildBotMicrostructureItems, type BotMicrostructureTone } from './botChartMicrostructureModel'

type BotChartMicrostructureStripProps = {
  marketStat: SymbolMarketStat | null
  lastPrice?: number | null
}

const toneClass: Record<BotMicrostructureTone, string> = {
  neutral: 'text-foreground',
  bid: 'text-[#38BDF8]',
  ask: 'text-[#F59E0B]',
  warning: 'text-[hsl(var(--tv-amber))]',
  muted: 'text-muted-foreground',
}

export function BotChartMicrostructureStrip({
  marketStat,
  lastPrice,
}: BotChartMicrostructureStripProps) {
  const items = buildBotMicrostructureItems(marketStat, lastPrice)

  return (
    <div className="rounded-lg border border-border/70 bg-background/82 px-3 py-2 text-xs shadow-lg backdrop-blur">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        {items.map((item) => (
          <span key={item.key} className="inline-flex items-baseline gap-1.5" title={item.title}>
            <span className="text-muted-foreground">{item.label}</span>
            <span className={cn('font-semibold tabular-nums', toneClass[item.tone])}>
              {item.value}
            </span>
          </span>
        ))}
      </div>
    </div>
  )
}
