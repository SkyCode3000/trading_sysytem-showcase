import type { CompileResponse, SymbolMarketStat } from '../lib/api'
import type { OhlcvBar } from '../store/appStore'

export const INITIAL_HISTORY_LIMIT = 4000
export const MARKET_STAT_REFRESH_MS = 15000
export const EXECUTION_DATA_REFRESH_MIN_MS = 2000
export const EXECUTION_DATA_HISTORY_LIMIT = 100_000
export const VISIBLE_SYNC_INTERVAL_MS = 30_000
export const VISIBLE_SYNC_MIN_HIDDEN_MS = 2_000
export const VISIBLE_SYNC_HISTORY_LIMIT = INITIAL_HISTORY_LIMIT

const INLINE_REALTIME_ENV = 'PINE_ALLOW_INLINE_REALTIME'
const INLINE_REALTIME_DISABLED_NEEDLE = 'Realtime Pine execution is disabled'

export type BotMonitorCompileInfo = {
  compileRes: CompileResponse
  cacheKey: string
  fromCache: boolean
}

export const normalizeMarketSymbol = (symbol?: string | null) => (symbol ?? '').trim().toUpperCase()

export const stripMarketVenue = (symbol: string) => symbol.split(':').pop() ?? symbol

export const sortBarsByTime = (bars: OhlcvBar[]) => bars.slice().sort((a, b) => a.time - b.time)

export const buildExecutionHistoryOptions = (liveBoundaryTime: number | null | undefined) => ({
  limit: EXECUTION_DATA_HISTORY_LIMIT,
  since: liveBoundaryTime ?? undefined,
})

export const errorMessage = (err: unknown, fallback = 'Request failed') =>
  err instanceof Error ? err.message : fallback

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

export const isBotWorkerMonitorStatus = (status?: string | null) =>
  (status ?? '').trim().toLowerCase() === 'running'

const readFiniteNumber = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null

export const readBotWorkerBar = (
  stats: Record<string, unknown> | null | undefined,
  key: 'last_bar' | 'last_confirmed_bar',
): OhlcvBar | null => {
  const raw = stats?.[key]
  if (!isRecord(raw)) return null
  const time = readFiniteNumber(raw.time)
  const open = readFiniteNumber(raw.open)
  const high = readFiniteNumber(raw.high)
  const low = readFiniteNumber(raw.low)
  const close = readFiniteNumber(raw.close)
  const volume = readFiniteNumber(raw.volume)
  if (time === null || open === null || high === null || low === null || close === null) {
    return null
  }
  return { time, open, high, low, close, volume: volume ?? 0 }
}

const isInlineRealtimeDisabledError = (err: unknown) => {
  const message = errorMessage(err, '')
  return (
    message.includes(INLINE_REALTIME_DISABLED_NEEDLE) ||
    message.includes(INLINE_REALTIME_ENV)
  )
}

export const isStaleCompileRuntimeError = (err: unknown) => {
  const message = errorMessage(err, '').toLowerCase()
  return (
    message.includes('ir') &&
    (message.includes('not found') ||
      message.includes('unknown') ||
      message.includes('missing') ||
      message.includes('expired'))
  )
}

export const realtimeFallbackMessage = (err: unknown) =>
  isInlineRealtimeDisabledError(err)
    ? `Realtime Pine is disabled by local safety guard (${INLINE_REALTIME_ENV}). Showing historical backtest and paper execution state.`
    : `Realtime monitor unavailable: ${errorMessage(err, 'failed to start realtime monitor')}`

export const findSymbolMarketStat = (stats: SymbolMarketStat[], symbol?: string | null) => {
  const target = normalizeMarketSymbol(symbol)
  if (!target) return null
  const targetBase = stripMarketVenue(target)
  return (
    stats.find((stat) => {
      const current = normalizeMarketSymbol(stat.symbol)
      const currentBase = stripMarketVenue(current)
      return current === target || current === targetBase || currentBase === targetBase
    }) ?? null
  )
}
