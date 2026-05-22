import type { BotBuilderSeed } from '../botBuilder/botBuilderTypes'
import type { BotResponse, BotStats } from '../../lib/api'
import type { TranslationKey } from '../../i18n'

type TFunction = (key: TranslationKey, values?: Record<string, string | number>) => string

export const STATUS_BADGE_CLASS: Record<string, string> = {
  running:
    'border-[hsl(var(--tv-green)/0.32)] bg-[hsl(var(--tv-green)/0.1)] text-[hsl(var(--tv-green))]',
  starting:
    'border-[hsl(var(--tv-amber)/0.32)] bg-[hsl(var(--tv-amber)/0.1)] text-[hsl(var(--tv-amber))]',
  stopped: 'border-border/80 bg-[hsl(var(--surface-soft)/0.42)] text-muted-foreground',
  error:
    'border-[hsl(var(--tv-red)/0.32)] bg-[hsl(var(--tv-red)/0.1)] text-[hsl(var(--tv-red))]',
  failed:
    'border-[hsl(var(--tv-red)/0.32)] bg-[hsl(var(--tv-red)/0.1)] text-[hsl(var(--tv-red))]',
}

export const isBotStats = (value: unknown): value is BotStats => {
  if (!value || typeof value !== 'object') return false
  const stats = value as BotStats
  return (
    typeof stats.realized_pnl === 'number' &&
    typeof stats.unrealized_pnl === 'number' &&
    typeof stats.net_pnl === 'number' &&
    typeof stats.position_qty === 'number' &&
    typeof stats.position_avg_price === 'number' &&
    typeof stats.fees_paid === 'number' &&
    typeof stats.orders === 'number' &&
    typeof stats.trades === 'number'
  )
}

export const isBotRunning = (bot: BotResponse) => {
  const status = (bot.status ?? '').toLowerCase()
  return status === 'running' || status === 'starting'
}

export const buildBotsAggregate = (bots: BotResponse[]) => {
  const running = bots.filter(isBotRunning).length
  const withPosition = bots.filter((bot) => Math.abs(bot.stats?.position_qty ?? 0) > 1e-9).length
  const netPnl = bots.reduce((sum, bot) => sum + (bot.stats?.net_pnl ?? 0), 0)
  return { running, withPosition, netPnl }
}

export const formatStatusLabel = (t: TFunction, status?: string | null) => {
  const normalized = status?.toLowerCase()
  if (!normalized) return t('bots.status.unknown')
  if (normalized === 'running') return t('bots.status.running')
  if (normalized === 'starting') return t('bots.status.starting')
  if (normalized === 'stopped') return t('bots.status.stopped')
  if (normalized === 'error') return t('bots.status.error')
  if (normalized === 'failed') return t('bots.status.failed')
  return status ?? t('bots.status.unknown')
}

export const formatSignedNumber = (value?: number | null, digits = 2, suffix = '') => {
  if (value == null || !Number.isFinite(value)) return '--'
  const formatted = Math.abs(value).toLocaleString(undefined, {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })
  const sign = value > 0 ? '+' : value < 0 ? '-' : ''
  return `${sign}${formatted}${suffix}`
}

export const formatNumber = (value?: number | null, digits = 2) => {
  if (value == null || !Number.isFinite(value)) return '--'
  return value.toLocaleString(undefined, {
    minimumFractionDigits: 0,
    maximumFractionDigits: digits,
  })
}

export const formatCompact = (value?: number | null) => {
  if (value == null || !Number.isFinite(value)) return '--'
  return Intl.NumberFormat(undefined, {
    notation: 'compact',
    maximumFractionDigits: 1,
  }).format(value)
}

export const formatRelativeTime = (t: TFunction, timestamp?: number | null) => {
  if (!timestamp || !Number.isFinite(timestamp)) return '--'
  const diffMs = Date.now() - timestamp
  if (diffMs < 30_000) return t('bots.time.now')
  if (diffMs < 3_600_000) {
    return t('bots.time.minutesAgo', { count: Math.max(1, Math.round(diffMs / 60_000)) })
  }
  if (diffMs < 86_400_000) {
    return t('bots.time.hoursAgo', { count: Math.max(1, Math.round(diffMs / 3_600_000)) })
  }
  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(timestamp))
}

export const buildPositionLabel = (t: TFunction, stats?: BotStats | null) => {
  const qty = stats?.position_qty ?? 0
  if (!Number.isFinite(qty) || Math.abs(qty) < 1e-9) return t('bots.position.flat')
  const side = qty > 0 ? t('bots.position.long') : t('bots.position.short')
  const size = formatNumber(Math.abs(qty), 4)
  const avgPrice = formatNumber(stats?.position_avg_price ?? null, 4)
  return `${side} ${size} @ ${avgPrice}`
}

export const extractBotSeed = (bot: BotResponse): BotBuilderSeed => {
  const config = bot.config && typeof bot.config === 'object' ? bot.config : {}
  const configRecord = config as Record<string, unknown>
  const inputs =
    configRecord.inputs && typeof configRecord.inputs === 'object'
      ? (configRecord.inputs as Record<string, unknown>)
      : {}
  const historyLimit =
    typeof configRecord.history_limit === 'number' && Number.isFinite(configRecord.history_limit)
      ? configRecord.history_limit
      : undefined

  return {
    scriptId: bot.script_id ?? null,
    symbol: bot.symbol,
    timeframe: bot.timeframe,
    inputs,
    historyLimit,
  }
}
