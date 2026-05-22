import type { BotFillRecord, BotLogRecord, BotOrderRecord, BotResponse } from '../../lib/api'
import { useI18n } from '../../i18n'
import { KeyValueRow, StatTile } from './BotDetailsUi'
import {
  formatCompact,
  formatNumber,
  formatSignedNumber,
  formatTime,
} from './botDetailsFormatters'
import { Panel, PanelContent, PanelHeader, PanelTitle } from '../ui/Panel'

type BotDetailsOverviewPanelProps = {
  bot: BotResponse
  scriptName: string
  orders: BotOrderRecord[]
  fills: BotFillRecord[]
  logs: BotLogRecord[]
}

const pnlTone = (value?: number | null) =>
  value != null && value > 0 ? 'positive' : value != null && value < 0 ? 'negative' : undefined

const formatRegime = (value?: string | null) =>
  value ? value.replace(/_/g, ' ').replace(/^\w/, (letter) => letter.toUpperCase()) : '--'

export default function BotDetailsOverviewPanel({
  bot,
  scriptName,
  orders,
  fills,
  logs,
}: BotDetailsOverviewPanelProps) {
  const { t } = useI18n()
  const stats = bot.stats
  const calibrationProfile = stats?.calibration?.active_profile ?? stats?.calibration?.profiles?.[0] ?? null
  const netPnl = stats?.net_pnl ?? null
  const unrealizedPnl = stats?.unrealized_pnl ?? null
  const realizedPnl = stats?.realized_pnl ?? null
  const lastPrice = stats?.last_price ?? null
  const positionQty = stats?.position_qty ?? null
  const avgPrice = stats?.position_avg_price ?? null
  const positionLabel =
    positionQty != null && Math.abs(positionQty) > 0
      ? `${positionQty > 0 ? t('bots.position.long') : t('bots.position.short')} ${formatNumber(Math.abs(positionQty), 4)}`
      : t('bots.position.flat')

  return (
    <div className="space-y-4">
      <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-5">
        <StatTile label={t('bots.netPnl')} value={formatSignedNumber(netPnl, 2)} tone={pnlTone(netPnl)} />
        <StatTile
          label={t('bots.unrealized')}
          value={formatSignedNumber(unrealizedPnl, 2)}
          tone={pnlTone(unrealizedPnl)}
        />
        <StatTile label={t('bots.position')} value={positionLabel} />
        <StatTile label={t('botDetails.lastPrice')} value={formatNumber(lastPrice, 4)} />
        <StatTile label={t('bots.realized')} value={formatSignedNumber(realizedPnl, 2)} />
        <StatTile label={t('botDetails.avgPrice')} value={formatNumber(avgPrice, 4)} />
        <StatTile label={t('botDetails.feesPaid')} value={formatNumber(stats?.fees_paid, 2)} />
        <StatTile
          label={t('botDetails.tradesOrders')}
          value={`${formatCompact(stats?.trades)} / ${formatCompact(stats?.orders)}`}
        />
        <StatTile
          label={t('botDetails.fillDrift')}
          value={formatSignedNumber(calibrationProfile?.avg_signed_fill_price_bps, 2, ' bps')}
        />
        <StatTile
          label={t('botDetails.fillLatency')}
          value={
            calibrationProfile
              ? `${formatNumber(calibrationProfile.avg_fill_latency_ms, 0)} ms`
              : '--'
          }
        />
      </div>

      <div className="grid gap-3 xl:grid-cols-[minmax(320px,0.85fr)_minmax(0,1.15fr)]">
        <Panel>
          <PanelHeader className="px-4 py-3">
            <PanelTitle className="text-sm">{t('botDetails.executionContext')}</PanelTitle>
          </PanelHeader>
          <PanelContent className="px-4 py-3">
            <KeyValueRow label={t('botBuilder.script')} value={scriptName} />
            <KeyValueRow label={t('botBuilder.symbol')} value={bot.symbol} />
            <KeyValueRow label={t('botBuilder.timeframe')} value={bot.timeframe} />
            <KeyValueRow label={t('botBuilder.mode')} value={bot.mode} />
            <KeyValueRow label={t('botDetails.venue')} value={calibrationProfile?.venue ?? 'paper'} />
            <KeyValueRow label={t('botDetails.liquidity')} value={formatRegime(calibrationProfile?.liquidity_regime)} />
            <KeyValueRow label={t('botDetails.created')} value={formatTime(bot.created_at)} />
            <KeyValueRow label={t('bots.updated')} value={formatTime(stats?.last_update ?? bot.updated_at)} />
          </PanelContent>
        </Panel>

        <Panel>
          <PanelHeader className="px-4 py-3">
            <PanelTitle className="text-sm">{t('botDetails.latestActivity')}</PanelTitle>
          </PanelHeader>
          <PanelContent className="space-y-3 px-4 py-3">
            <div className="rounded-[14px] border border-border/70 bg-[hsl(var(--surface-soft)/0.18)] px-3 py-3">
              <div className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">{t('botDetails.lastOrder')}</div>
              {orders[0] ? (
                <div className="mt-2 text-sm text-foreground">
                  {orders[0].side.toUpperCase()} {formatNumber(orders[0].qty, 4)} {orders[0].order_type}
                  <div className="mt-1 text-xs text-muted-foreground">
                    {formatTime(orders[0].created_at)} | {orders[0].status} | {formatNumber(orders[0].stop_price ?? orders[0].price, 4)}
                  </div>
                </div>
              ) : (
                <div className="mt-2 text-sm text-muted-foreground">{t('botDetails.noOrdersYet')}</div>
              )}
            </div>

            <div className="rounded-[14px] border border-border/70 bg-[hsl(var(--surface-soft)/0.18)] px-3 py-3">
              <div className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">{t('botDetails.lastFill')}</div>
              {fills[0] ? (
                <div className="mt-2 text-sm text-foreground">
                  {formatNumber(fills[0].qty, 4)} @ {formatNumber(fills[0].price, 4)}
                  <div className="mt-1 text-xs text-muted-foreground">
                    {formatTime(fills[0].timestamp)} | {t('botDetails.fee')} {formatNumber(fills[0].fee, 4)}
                  </div>
                </div>
              ) : (
                <div className="mt-2 text-sm text-muted-foreground">{t('botDetails.noFillsYet')}</div>
              )}
            </div>

            <div className="rounded-[14px] border border-border/70 bg-[hsl(var(--surface-soft)/0.18)] px-3 py-3">
              <div className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">{t('botDetails.calibration')}</div>
              {calibrationProfile ? (
                <div className="mt-2 text-sm text-foreground">
                  {formatCompact(calibrationProfile.observation_count)} samples | max {formatNumber(calibrationProfile.max_abs_fill_price_bps, 2)} bps
                  <div className="mt-1 text-xs text-muted-foreground">
                    rejects {formatNumber(calibrationProfile.rejection_rate * 100, 2)}% | cancel races {calibrationProfile.cancel_race_count}
                  </div>
                </div>
              ) : (
                <div className="mt-2 text-sm text-muted-foreground">{t('botDetails.noDriftSamples')}</div>
              )}
            </div>

            <div className="rounded-[14px] border border-border/70 bg-[hsl(var(--surface-soft)/0.18)] px-3 py-3">
              <div className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">{t('botDetails.lastLog')}</div>
              {logs[0] ? (
                <div className="mt-2 text-sm text-foreground">
                  {logs[0].message}
                  <div className="mt-1 text-xs text-muted-foreground">
                    {formatTime(logs[0].created_at)} | {logs[0].level}
                  </div>
                </div>
              ) : (
                <div className="mt-2 text-sm text-muted-foreground">{t('botDetails.noLogsYet')}</div>
              )}
            </div>
          </PanelContent>
        </Panel>
      </div>
    </div>
  )
}
