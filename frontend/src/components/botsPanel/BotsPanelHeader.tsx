import { Bot, Plus } from 'lucide-react'
import Button from '../ui/Button'
import { PanelHeader, PanelTitle } from '../ui/Panel'
import { SummaryTile } from './BotsPanelStats'
import { formatCompact, formatSignedNumber } from './botsPanelModel'

interface BotsPanelHeaderProps {
  scriptId?: string | null
  totalBots: number
  runningBots: number
  positionedBots: number
  builderActive: boolean
  onOpenBuilder: () => void
}

export function BotsPanelHeader({
  scriptId,
  totalBots,
  runningBots,
  positionedBots,
  builderActive,
  onOpenBuilder,
}: BotsPanelHeaderProps) {
  return (
    <PanelHeader className="px-4 py-3">
      <div className="min-w-0">
        <div className="flex min-w-0 items-center gap-3">
          <Bot size={16} className="text-muted-foreground" />
          <PanelTitle>{scriptId ? 'Strategy Bots' : 'Bots'}</PanelTitle>
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
          <span className="rounded-full border border-border/70 bg-[hsl(var(--surface-soft)/0.3)] px-2 py-1">
            {totalBots} total
          </span>
          <span className="rounded-full border border-border/70 bg-[hsl(var(--surface-soft)/0.3)] px-2 py-1">
            {runningBots} live
          </span>
          <span className="rounded-full border border-border/70 bg-[hsl(var(--surface-soft)/0.3)] px-2 py-1">
            {positionedBots} in position
          </span>
        </div>
      </div>
      <Button
        variant={builderActive ? 'primary' : 'secondary'}
        size="sm"
        onClick={onOpenBuilder}
        className="rounded-full whitespace-nowrap"
      >
        <Plus size={14} />
        New
      </Button>
    </PanelHeader>
  )
}

export function BotsPanelSummary({
  runningBots,
  netPnl,
  positionedBots,
}: {
  runningBots: number
  netPnl: number
  positionedBots: number
}) {
  return (
    <div className="border-b border-border/60 px-4 py-3">
      <div className="grid grid-cols-3 gap-2">
        <SummaryTile label="Live" value={formatCompact(runningBots)} />
        <SummaryTile
          label="Net PnL"
          value={formatSignedNumber(netPnl, 2)}
          tone={netPnl > 0 ? 'positive' : netPnl < 0 ? 'negative' : undefined}
        />
        <SummaryTile label="In Position" value={formatCompact(positionedBots)} />
      </div>
    </div>
  )
}
