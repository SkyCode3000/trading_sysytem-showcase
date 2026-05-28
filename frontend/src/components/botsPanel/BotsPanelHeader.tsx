import { Bot, Plus } from 'lucide-react'
import { useI18n } from '../../i18n'
import Button from '../ui/Button'
import { PanelHeader, PanelTitle } from '../ui/Panel'
import Select from '../ui/Select'
import { SummaryTile } from './BotsPanelStats'
import { formatCompact, formatSignedNumber } from './botsPanelModel'

interface BotsPanelHeaderProps {
  isStrategyScoped: boolean
  totalBots: number
  runningBots: number
  positionedBots: number
  builderActive: boolean
  allBotsRunning: number
  allBotsTotal: number
  scope: string
  scopeOptions: Array<{
    label: string
    running: number
    total: number
    value: string
  }>
  onScopeChange: (scope: string) => void
  onOpenBuilder: () => void
  canCreateBot: boolean
}

export function BotsPanelHeader({
  isStrategyScoped,
  totalBots,
  runningBots,
  positionedBots,
  builderActive,
  allBotsRunning,
  allBotsTotal,
  scope,
  scopeOptions,
  onScopeChange,
  onOpenBuilder,
  canCreateBot,
}: BotsPanelHeaderProps) {
  const { t } = useI18n()
  const hasStrategyOptions = scopeOptions.length > 0
  return (
    <PanelHeader className="items-start px-4 py-3">
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 items-center gap-3">
          <Bot size={16} className="text-muted-foreground" />
          <PanelTitle>{isStrategyScoped ? t('bots.strategyBots') : t('workspace.bots.label')}</PanelTitle>
        </div>
        {hasStrategyOptions ? (
          <div className="mt-3">
            <label className="sr-only" htmlFor="bot-scope-filter">
              {t('bots.scope.label')}
            </label>
            <Select
              id="bot-scope-filter"
              value={scope}
              aria-label={t('bots.scope.label')}
              searchable={false}
              className="h-9 text-xs font-semibold"
              menuClassName="rounded-xl"
              onChange={(event) => onScopeChange(event.target.value)}
            >
              <option value="all">
                {t('bots.scope.all')} ({allBotsRunning}/{allBotsTotal})
              </option>
              <optgroup label={t('bots.scope.strategies')}>
                {scopeOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label} ({option.running}/{option.total})
                  </option>
                ))}
              </optgroup>
            </Select>
          </div>
        ) : null}
        <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
          <span className="rounded-full border border-border/70 bg-[hsl(var(--surface-soft)/0.28)] px-2 py-1">
            {totalBots} {t('bots.total')}
          </span>
          <span className="rounded-full border border-border/70 bg-[hsl(var(--surface-soft)/0.28)] px-2 py-1">
            {runningBots} {t('bots.live')}
          </span>
          <span className="rounded-full border border-border/70 bg-[hsl(var(--surface-soft)/0.28)] px-2 py-1">
            {positionedBots} {t('bots.inPosition')}
          </span>
        </div>
      </div>
      <Button
        variant={builderActive ? 'primary' : 'secondary'}
        size="sm"
        onClick={onOpenBuilder}
        disabled={!canCreateBot}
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
        <SummaryTile label={t('bots.live')} value={formatCompact(runningBots)} className="py-2.5" />
        <SummaryTile
          label={t('bots.netPnl')}
          value={formatSignedNumber(netPnl, 2)}
          tone={netPnl > 0 ? 'positive' : netPnl < 0 ? 'negative' : undefined}
          className="py-2.5"
        />
        <SummaryTile label={t('bots.inPosition')} value={formatCompact(positionedBots)} className="py-2.5" />
      </div>
    </div>
  )
}
