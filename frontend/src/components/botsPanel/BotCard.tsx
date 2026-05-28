import { MoreHorizontal, Play, Square } from 'lucide-react'
import type { Ref } from 'react'
import type { BotBuilderSeed } from '../botBuilder/botBuilderTypes'
import type { BotResponse } from '../../lib/api'
import { cn } from '../../lib/cn'
import { useI18n } from '../../i18n'
import Button from '../ui/Button'
import IconButton from '../ui/IconButton'
import { InlineStat } from './BotsPanelStats'
import {
  STATUS_BADGE_CLASS,
  buildPositionLabel,
  extractBotSeed,
  formatCompact,
  formatNumber,
  formatRelativeTime,
  formatSignedNumber,
  formatStatusLabel,
  isBotRunning,
} from './botsPanelModel'

interface BotCardProps {
  bot: BotResponse
  scriptName: string
  isSelected: boolean
  isMutating: boolean
  isMenuOpen: boolean
  menuRef: Ref<HTMLDivElement>
  onSelect: (botId: string) => void
  onRunAction: (bot: BotResponse, action: 'start' | 'stop') => void
  onToggleMenu: (botId: string) => void
  onDuplicateBot: (seed: BotBuilderSeed) => void
  onDeleteBot: (bot: BotResponse) => void
  canControlBot: boolean
  canWriteBot: boolean
}

type MetricTone = 'positive' | 'negative'

function FooterMetric({
  label,
  value,
  tone,
}: {
  label: string
  value: string
  tone?: MetricTone
}) {
  return (
    <div className="min-w-0 rounded-md border border-border/55 bg-[hsl(var(--surface-soft)/0.16)] px-2 py-1.5">
      <div className="truncate text-[9px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
        {label}
      </div>
      <div
        className={cn(
          'mt-1 truncate text-[11px] font-semibold text-foreground/90',
          tone === 'positive' && 'text-[hsl(var(--tv-green))]',
          tone === 'negative' && 'text-[hsl(var(--tv-red))]',
        )}
      >
        {value}
      </div>
    </div>
  )
}

export default function BotCard({
  bot,
  scriptName,
  isSelected,
  isMutating,
  isMenuOpen,
  menuRef,
  onSelect,
  onRunAction,
  onToggleMenu,
  onDuplicateBot,
  onDeleteBot,
  canControlBot,
  canWriteBot,
}: BotCardProps) {
  const { t } = useI18n()
  const status = (bot.status ?? 'unknown').toLowerCase()
  const isRunning = isBotRunning(bot)
  const statusClass = STATUS_BADGE_CLASS[status] ?? STATUS_BADGE_CLASS.stopped
  const stats = bot.stats
  const netPnl = stats?.net_pnl ?? null
  const unrealizedPnl = stats?.unrealized_pnl ?? null
  const realizedPnl = stats?.realized_pnl ?? null
  const feesPaid = stats?.fees_paid ?? null
  const lastPrice = stats?.last_price ?? null
  const orders = stats?.orders ?? 0
  const trades = stats?.trades ?? 0
  const updatedAt = stats?.last_update ?? bot.updated_at
  const metaTone = netPnl != null && netPnl > 0 ? 'positive' : netPnl != null && netPnl < 0 ? 'negative' : undefined
  const unrealizedTone =
    unrealizedPnl != null && unrealizedPnl > 0
      ? 'positive'
      : unrealizedPnl != null && unrealizedPnl < 0
        ? 'negative'
        : undefined
  const realizedTone =
    realizedPnl != null && realizedPnl > 0
      ? 'positive'
      : realizedPnl != null && realizedPnl < 0
        ? 'negative'
        : undefined

  return (
    <article
      className={cn(
        'relative overflow-visible rounded-lg border transition-all',
        isSelected
          ? 'border-[hsl(var(--primary)/0.34)] bg-[hsl(var(--surface-soft)/0.3)] shadow-[0_12px_26px_hsl(var(--shadow)/0.18)]'
          : 'border-border/60 bg-[hsl(var(--surface-soft)/0.12)] hover:border-[hsl(var(--primary)/0.18)] hover:bg-[hsl(var(--surface-soft)/0.18)]',
      )}
    >
      <div className="cursor-pointer px-3 py-3" onClick={() => onSelect(bot.id)}>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <div className="font-mono text-[15px] font-semibold text-foreground">{bot.symbol}</div>
              <span className="rounded-full border border-border/75 bg-[hsl(var(--surface-soft)/0.45)] px-2 py-0.5 text-[11px] text-muted-foreground">
                {bot.timeframe}
              </span>
              <span
                className={cn(
                  'rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.14em]',
                  statusClass,
                )}
              >
                {formatStatusLabel(t, bot.status)}
              </span>
            </div>
            <div className="mt-1.5 truncate text-[13px] text-foreground/88">{scriptName}</div>
          </div>

          <div className="flex shrink-0 items-start gap-2">
            <div className="hidden text-right text-[11px] text-muted-foreground md:block">
              <div>{t('bots.updated')}</div>
              <div className="mt-1 text-foreground/80">{formatRelativeTime(t, updatedAt)}</div>
            </div>

            <Button
              size="xs"
              variant={isRunning ? 'outline' : 'secondary'}
              className={cn(
                'rounded-full px-3',
                isRunning
                  ? 'border-[hsl(var(--tv-red)/0.3)] text-[hsl(var(--tv-red))]'
                  : 'border-[hsl(var(--tv-green)/0.28)] text-[hsl(var(--tv-green))]',
              )}
              disabled={isMutating || !canControlBot}
              onClick={(event) => {
                event.stopPropagation()
                onRunAction(bot, isRunning ? 'stop' : 'start')
              }}
            >
              {isRunning ? <Square size={12} /> : <Play size={12} />}
              {isMutating ? '...' : isRunning ? t('bots.stop') : t('bots.start')}
            </Button>

            <div className="relative" ref={isMenuOpen ? menuRef : null}>
              <IconButton
                icon={<MoreHorizontal size={15} />}
                className="h-8 w-8 rounded-full"
                aria-label={t('bots.actionsFor', { symbol: bot.symbol })}
                onClick={(event) => {
                  event.stopPropagation()
                  onToggleMenu(bot.id)
                }}
              />
              {isMenuOpen ? (
                <div className="absolute right-0 top-10 z-20 min-w-[170px] rounded-[14px] border border-border/80 bg-[hsl(var(--surface)/0.98)] p-1.5 shadow-[0_18px_36px_hsl(var(--shadow)/0.32)] backdrop-blur-xl">
                  <button
                    type="button"
                    disabled={!canWriteBot}
                    className="flex w-full items-center rounded-[10px] px-3 py-2 text-left text-sm text-foreground transition hover:bg-[hsl(var(--surface-soft)/0.7)]"
                    onClick={(event) => {
                      event.stopPropagation()
                      onDuplicateBot(extractBotSeed(bot))
                      onToggleMenu(bot.id)
                    }}
                  >
                    {t('bots.newFromSetup')}
                  </button>
                  <button
                    type="button"
                    disabled={!canWriteBot}
                    className="flex w-full items-center rounded-[10px] px-3 py-2 text-left text-sm text-[hsl(var(--tv-red))] transition hover:bg-[hsl(var(--tv-red)/0.12)]"
                    onClick={(event) => {
                      event.stopPropagation()
                      onDeleteBot(bot)
                    }}
                  >
                    {t('bots.deleteBot')}
                  </button>
                </div>
              ) : null}
            </div>
          </div>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-1.5 min-[1500px]:grid-cols-[minmax(0,0.72fr)_minmax(0,0.72fr)_minmax(0,1.24fr)_minmax(92px,0.72fr)]">
          <InlineStat
            label={t('bots.netPnl')}
            value={formatSignedNumber(netPnl, 2)}
            tone={metaTone}
            className="rounded-md border border-border/55 bg-[hsl(var(--surface-soft)/0.16)] px-2 py-1.5"
          />
          <InlineStat
            label={t('bots.unrealized')}
            value={formatSignedNumber(unrealizedPnl, 2)}
            tone={unrealizedTone}
            className="rounded-md border border-border/55 bg-[hsl(var(--surface-soft)/0.16)] px-2 py-1.5"
          />
          <InlineStat
            label={t('bots.position')}
            value={buildPositionLabel(t, stats)}
            className="rounded-md border border-border/55 bg-[hsl(var(--surface-soft)/0.16)] px-2 py-1.5"
            valueClassName="whitespace-normal break-words text-[12px] leading-snug"
          />
          <InlineStat
            label={t('bots.last')}
            value={formatNumber(lastPrice, 4)}
            className="rounded-md border border-border/55 bg-[hsl(var(--surface-soft)/0.16)] px-2 py-1.5"
          />
        </div>

        <div className="mt-1.5 grid grid-cols-2 gap-1.5 min-[1500px]:grid-cols-4">
          <FooterMetric label={t('bots.realized')} value={formatSignedNumber(realizedPnl, 2)} tone={realizedTone} />
          <FooterMetric label={t('bots.fees')} value={formatNumber(feesPaid, 2)} />
          <FooterMetric label={t('bots.orders')} value={formatCompact(orders)} />
          <FooterMetric label={t('bots.trades')} value={formatCompact(trades)} />
          <div className="col-span-2 text-[11px] text-muted-foreground md:hidden min-[1500px]:col-span-4">
            {t('bots.updated')} {formatRelativeTime(t, updatedAt)}
          </div>
        </div>
      </div>
    </article>
  )
}
