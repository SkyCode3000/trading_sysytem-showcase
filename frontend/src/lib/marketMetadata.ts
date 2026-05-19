import { api, type SymbolMarketStat } from './api'

type CacheEntry<T> = {
  value: T | null
  loadedAt: number
  promise: Promise<T> | null
}

type CacheOptions = {
  forceRefresh?: boolean
  maxAgeMs?: number
}

const DEFAULT_METADATA_TTL_MS = 5 * 60 * 1000
const DEFAULT_MARKET_STATS_TTL_MS = 15 * 1000

const symbolsCache: CacheEntry<string[]> = {
  value: null,
  loadedAt: 0,
  promise: null,
}

const timeframesCache: CacheEntry<string[]> = {
  value: null,
  loadedAt: 0,
  promise: null,
}

const symbolMarketStatsCache: CacheEntry<SymbolMarketStat[]> = {
  value: null,
  loadedAt: 0,
  promise: null,
}

const hasFreshValue = <T>(entry: CacheEntry<T>, maxAgeMs: number) =>
  entry.value !== null && Date.now() - entry.loadedAt <= maxAgeMs

const loadCachedValue = async <T>(
  entry: CacheEntry<T>,
  loader: () => Promise<T>,
  options?: CacheOptions
): Promise<T> => {
  const maxAgeMs = options?.maxAgeMs ?? DEFAULT_METADATA_TTL_MS
  if (!options?.forceRefresh && hasFreshValue(entry, maxAgeMs)) {
    return entry.value as T
  }

  if (entry.promise) {
    return entry.promise
  }

  entry.promise = loader()
    .then((value) => {
      entry.value = value
      entry.loadedAt = Date.now()
      return value
    })
    .catch((error) => {
      if (entry.value !== null) {
        return entry.value
      }
      throw error
    })
    .finally(() => {
      entry.promise = null
    })

  return entry.promise
}

export const peekCachedSymbols = () => symbolsCache.value

export const peekCachedTimeframes = () => timeframesCache.value

export const peekCachedSymbolMarketStats = () => symbolMarketStatsCache.value

export const loadSymbols = async (options?: CacheOptions) =>
  loadCachedValue(
    symbolsCache,
    async () => {
      const response = await api.getSymbols()
      return response.symbols ?? []
    },
    options
  )

export const loadTimeframes = async (options?: CacheOptions) =>
  loadCachedValue(
    timeframesCache,
    async () => {
      const response = await api.getTimeframes()
      return [...new Set(response.timeframes ?? [])]
    },
    options
  )

export const loadSymbolMarketStats = async (options?: CacheOptions) =>
  loadCachedValue(
    symbolMarketStatsCache,
    async () => {
      const response = await api.getSymbolMarketStats()
      return response.stats ?? []
    },
    {
      maxAgeMs: options?.maxAgeMs ?? DEFAULT_MARKET_STATS_TTL_MS,
      forceRefresh: options?.forceRefresh,
    }
  )

export const preloadSymbolSearchData = async (): Promise<void> => {
  await Promise.allSettled([loadSymbols(), loadSymbolMarketStats()])
}
