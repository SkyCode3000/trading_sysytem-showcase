export type SmartRunDepth = 'smart' | 'deep' | 'market_fit'

export const SMART_RUN_MAX_CONFIGS = 180

export const DEEP_RUN_MAX_EVALS = 600
export const DEEP_RUN_SCOUT_EVALS = 160
export const DEEP_RUN_TOP_K = 20
export const DEEP_RUN_SYMBOL_LIMIT = 4
export const DEEP_RUN_TIMEFRAME_LIMIT = 4
export const DEEP_RUN_SYMBOL_PRIORITY = ['BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'BNBUSDT']
export const DEEP_RUN_TIMEFRAME_PRIORITY = ['5m', '15m', '1h', '4h']

export const MARKET_FIT_RUN_MAX_EVALS = 1_200
export const MARKET_FIT_RUN_SCOUT_EVALS = 300
export const MARKET_FIT_RUN_SYMBOL_LIMIT = 12
export const MARKET_FIT_RUN_TIMEFRAME_LIMIT = 6
export const MARKET_FIT_RUN_TOP_K = 30
export const MARKET_FIT_MIN_HEALTH_SCORE = 0.76
export const MARKET_FIT_STRONG_HEALTH_SCORE = 0.86
export const MARKET_FIT_MIN_MARKET_SLOTS = 24
export const MARKET_FIT_SYMBOL_PRIORITY = [
  'BTCUSDT',
  'ETHUSDT',
  'SOLUSDT',
  'BNBUSDT',
  'XRPUSDT',
  'ADAUSDT',
  'DOGEUSDT',
  'LINKUSDT',
  'AVAXUSDT',
  'DOTUSDT',
  'LTCUSDT',
  'MATICUSDT',
]
export const MARKET_FIT_TIMEFRAME_PRIORITY = ['5m', '15m', '30m', '1h', '4h', '1d']

export const dedupeNonEmpty = (values: string[]) =>
  values
    .map((value) => value.trim())
    .filter((value, index, all) => value.length > 0 && all.indexOf(value) === index)

export const selectSupportedMarkets = ({
  available,
  current,
  fallback,
  limit,
  preferCurrent,
  priority,
}: {
  available?: string[] | null
  current: string
  fallback: string[]
  limit: number
  preferCurrent?: boolean
  priority: string[]
}) => {
  const supported = available && available.length > 0 ? new Set(available) : null
  const candidates = dedupeNonEmpty(
    preferCurrent === false
      ? [...priority, current, ...fallback]
      : [current, ...priority, ...fallback],
  )
  const selected = candidates
    .filter((value) => !supported || supported.has(value))
    .slice(0, limit)
  if (selected.length > 0) return selected
  return [current.trim() || fallback[0] || priority[0]]
}

export const adaptiveMaxEvals = (totalConfigs: number, depth: SmartRunDepth) => {
  if (totalConfigs <= 1) return 1
  if (depth === 'market_fit') return Math.min(Math.max(totalConfigs, 240), MARKET_FIT_RUN_MAX_EVALS)
  if (depth === 'deep') return Math.min(Math.max(totalConfigs, 120), DEEP_RUN_MAX_EVALS)
  return Math.min(Math.max(totalConfigs * 3, 48), SMART_RUN_MAX_CONFIGS)
}

export const adaptiveScoutEvals = (totalConfigs: number, depth: SmartRunDepth) => {
  if (totalConfigs <= 1) return 1
  if (depth === 'market_fit') {
    return Math.min(Math.max(Math.ceil(totalConfigs * 0.18), 80), MARKET_FIT_RUN_SCOUT_EVALS)
  }
  if (depth === 'deep') {
    return Math.min(Math.max(Math.ceil(totalConfigs * 0.2), 40), DEEP_RUN_SCOUT_EVALS)
  }
  return Math.min(Math.max(totalConfigs, 24), 64)
}

export const lookbackForDepth = (depth: SmartRunDepth) => {
  if (depth === 'market_fit') return { amount: 540, unit: 'day' as const }
  if (depth === 'deep') return { amount: 365, unit: 'day' as const }
  return { amount: 180, unit: 'day' as const }
}

export const topKForDepth = (depth: SmartRunDepth) => {
  if (depth === 'market_fit') return MARKET_FIT_RUN_TOP_K
  if (depth === 'deep') return DEEP_RUN_TOP_K
  return 12
}
