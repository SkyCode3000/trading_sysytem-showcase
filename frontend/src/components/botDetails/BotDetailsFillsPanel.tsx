import type { BotFillRecord } from '../../lib/api'
import { useI18n } from '../../i18n'
import { Panel, PanelContent, PanelHeader, PanelTitle } from '../ui/Panel'
import { EmptyPanel } from './BotDetailsUi'
import { formatNumber, formatTime } from './botDetailsFormatters'

type BotDetailsFillsPanelProps = {
  fills: BotFillRecord[]
  isLoading: boolean
}

export default function BotDetailsFillsPanel({
  fills,
  isLoading,
}: BotDetailsFillsPanelProps) {
  const { t } = useI18n()
  return (
    <Panel>
      <PanelHeader className="px-4 py-3">
        <PanelTitle className="text-sm">{t('botDetails.recentFills')}</PanelTitle>
      </PanelHeader>
      <PanelContent className="space-y-2 px-4 py-4">
        {isLoading ? (
          <div className="text-sm text-muted-foreground">{t('botDetails.loadingFills')}</div>
        ) : fills.length === 0 ? (
          <EmptyPanel title={t('botDetails.noFillsYet')} subtitle={t('botDetails.noFillsCopy')} />
        ) : (
          fills.slice(0, 20).map((fill) => (
            <div
              key={fill.id}
              className="flex items-center justify-between gap-3 rounded-[16px] border border-border/70 bg-[hsl(var(--surface-soft)/0.18)] px-3 py-3"
            >
              <div>
                <div className="text-sm font-semibold text-foreground">
                  {formatNumber(fill.qty, 4)} @ {formatNumber(fill.price, 4)}
                </div>
                <div className="mt-1 text-xs text-muted-foreground">{formatTime(fill.timestamp)}</div>
              </div>
              <div className="text-right text-xs text-muted-foreground">
                <div>{t('botDetails.fee')} {formatNumber(fill.fee, 4)}</div>
                <div className="mt-1 font-mono text-[11px] text-foreground/72">{fill.order_id ?? t('botDetails.manual')}</div>
              </div>
            </div>
          ))
        )}
      </PanelContent>
    </Panel>
  )
}
