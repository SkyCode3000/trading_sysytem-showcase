import type { BotBuilderSeed } from '../botBuilder/botBuilderTypes'
import type { BotResponse, BotStats } from '../../lib/api'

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

export const formatStatusLabel = (status?: string | null) => {
  const normalized = status?.toLowerCase()
  if (!normalized) return 'Unknown'
  if (normalized === 'running') return 'Running'
  if (normalized === 'starting') return 'Starting'
  if (normalized === 'stopped') return 'Stopped'
  if (normalized === 'error') return 'Error'
  if (normalized === 'failed') return 'Failed'
  return status ?? 'Unknown'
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

export const formatRelativeTime = (timestamp?: number | null) => {
  if (!timestamp || !Number.isFinite(timestamp)) return '--'
  const diffMs = Date.now() - timestamp
  if (diffMs < 30_000) return 'now'
  if (diffMs < 3_600_000) return `${Math.max(1, Math.round(diffMs / 60_000))}m ago`
  if (diffMs < 86_400_000) return `${Math.max(1, Math.round(diffMs / 3_600_000))}h ago`
  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(timestamp))
}

export const buildPositionLabel = (stats?: BotStats | null) => {
  const qty = stats?.position_qty ?? 0
  if (!Number.isFinite(qty) || Math.abs(qty) < 1e-9) return 'Flat'
  const side = qty > 0 ? 'Long' : 'Short'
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
