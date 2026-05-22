import { Bot, Plus } from 'lucide-react'
import { useI18n } from '../../i18n'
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
  const { t } = useI18n()
  return (
    <PanelHeader className="px-4 py-3">
      <div className="min-w-0">
        <div className="flex min-w-0 items-center gap-3">
          <Bot size={16} className="text-muted-foreground" />
          <PanelTitle>{scriptId ? t('bots.strategyBots') : t('workspace.bots.label')}</PanelTitle>
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
          <span className="rounded-full border border-border/70 bg-[hsl(var(--surface-soft)/0.3)] px-2 py-1">
            {totalBots} {t('bots.total')}
          </span>
          <span className="rounded-full border border-border/70 bg-[hsl(var(--surface-soft)/0.3)] px-2 py-1">
            {runningBots} {t('bots.live')}
          </span>
          <span className="rounded-full border border-border/70 bg-[hsl(var(--surface-soft)/0.3)] px-2 py-1">
            {positionedBots} {t('bots.inPosition')}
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
        {t('bots.newBot')}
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
  const { t } = useI18n()
  return (
    <div className="border-b border-border/60 px-4 py-3">
      <div className="grid grid-cols-3 gap-2">
        <SummaryTile label={t('bots.live')} value={formatCompact(runningBots)} />
        <SummaryTile
          label={t('bots.netPnl')}
          value={formatSignedNumber(netPnl, 2)}
          tone={netPnl > 0 ? 'positive' : netPnl < 0 ? 'negative' : undefined}
        />
        <SummaryTile label={t('bots.inPosition')} value={formatCompact(positionedBots)} />
      </div>
    </div>
  )
}
