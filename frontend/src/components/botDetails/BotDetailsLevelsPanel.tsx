import { SlidersHorizontal } from 'lucide-react'
import type { BotOrderRecord, BotResponse } from '../../lib/api'
import { useI18n } from '../../i18n'
import { useBotChartStore } from '../../store/botChartStore'
import { buildBotOrderLevels } from '../botChart/botChartOverlayModel'
import { Panel, PanelContent, PanelHeader, PanelTitle } from '../ui/Panel'
import { EmptyPanel } from './BotDetailsUi'
import { formatNumber } from './botDetailsFormatters'

type BotDetailsLevelsPanelProps = {
  bot: BotResponse
  orders: BotOrderRecord[]
}

const roleTone: Record<string, string> = {
  stop_loss: 'text-[hsl(var(--tv-red))]',
  take_profit: 'text-[hsl(var(--tv-green))]',
  stop: 'text-[hsl(var(--tv-amber))]',
  entry: 'text-[hsl(var(--tv-blue))]',
  limit: 'text-[hsl(var(--tv-blue))]',
  target: 'text-[hsl(var(--tv-green))]',
}

export default function BotDetailsLevelsPanel({ bot, orders }: BotDetailsLevelsPanelProps) {
  const { t } = useI18n()
  const chartOrders = useBotChartStore((state) => state.botOrders)
  const sourceOrders = chartOrders.length > 0 ? chartOrders : orders
  const levels = buildBotOrderLevels(sourceOrders, bot.stats?.position_qty)

  return (
    <Panel className="mb-4">
      <PanelHeader className="px-4 py-3">
        <PanelTitle className="flex items-center gap-2 text-sm">
          <SlidersHorizontal size={14} />
          {t('botDetails.liveLevels')}
        </PanelTitle>
      </PanelHeader>
      <PanelContent className="px-4 py-3">
        {levels.length === 0 ? (
          <EmptyPanel title={t('botDetails.noActiveLevels')} subtitle={t('botDetails.noActiveLevelsCopy')} />
        ) : (
          <div className="space-y-2">
            {levels.slice(0, 12).map((level) => (
              <div
                key={level.id}
                className="rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.18)] px-3 py-2"
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className={`text-sm font-semibold ${roleTone[level.role] ?? 'text-foreground'}`}>
                      {level.label}
                    </div>
                    <div className="mt-1 truncate text-xs text-muted-foreground">
                      {level.side.toUpperCase()} {level.orderType}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-sm font-medium text-foreground">
                      {formatNumber(level.price, 4)}
                    </div>
                    <div className="mt-1 text-xs text-muted-foreground">{level.status}</div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </PanelContent>
    </Panel>
  )
}
