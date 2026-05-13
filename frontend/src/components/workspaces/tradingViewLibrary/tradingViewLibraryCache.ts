import type {
  TradingViewImportedScript,
  TradingViewSearchItem,
  TradingViewSearchResponse,
} from '../../../lib/api'
import type { TradingViewScriptType, TradingViewSortMode } from './tradingViewLibraryModel'

const SEARCH_CACHE_KEY = 'pine_tradingview_library_search_cache_v1'
const IMPORTS_CACHE_KEY = 'pine_tradingview_library_imports_cache_v1'
const CACHE_VERSION = 1
const MAX_SEARCH_CACHE_ENTRIES = 12

export const TRADINGVIEW_LIBRARY_SEARCH_CACHE_FRESH_MS = 24 * 60 * 60 * 1000
export const TRADINGVIEW_LIBRARY_SEARCH_CACHE_MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000
export const TRADINGVIEW_LIBRARY_IMPORTS_CACHE_MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000
export const TRADINGVIEW_LIBRARY_CACHE_HYDRATION_DELAY_MS = 1_000

type SearchCacheRequest = {
  query: string
  scriptType: TradingViewScriptType
  sortMode: TradingViewSortMode
  pages: number
  limit: number
}

type SearchCacheEntry = {
  version: typeof CACHE_VERSION
  key: string
  savedAt: number
  request: SearchCacheRequest
  response: TradingViewSearchResponse
}

type SearchCacheStore = {
  version: typeof CACHE_VERSION
  entries: Record<string, SearchCacheEntry>
}

type ImportsCacheStore = {
  version: typeof CACHE_VERSION
  savedAt: number
  items: TradingViewImportedScript[]
}

export type TradingViewLibraryCachedSearch = {
  response: TradingViewSearchResponse
  savedAt: number
  fresh: boolean
  loadedPages: number
}

const normalizeQuery = (query: string) => query.trim() || 'strategy'

const searchCacheKey = (
  query: string,
  scriptType: TradingViewScriptType,
  sortMode: TradingViewSortMode,
) => `${scriptType}:${sortMode}:${normalizeQuery(query).toLowerCase()}`

const getStorage = () => {
  if (typeof window !== 'undefined') return window.localStorage
  const maybeStorage = (globalThis as { localStorage?: Storage }).localStorage
  return maybeStorage ?? null
}

const safeParse = <T>(raw: string | null): T | null => {
  if (!raw) return null
  try {
    return JSON.parse(raw) as T
  } catch {
    return null
  }
}

const safeWrite = (key: string, value: unknown) => {
  const storage = getStorage()
  if (!storage) return
  try {
    storage.setItem(key, JSON.stringify(value))
  } catch {
    // Cache writes are opportunistic; quota/private-mode failures should not block the importer.
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value)

const isSearchItem = (value: unknown): value is TradingViewSearchItem => {
  if (!isRecord(value)) return false
  return (
    typeof value.external_id === 'string' &&
    typeof value.name === 'string' &&
    typeof value.detail_url === 'string' &&
    isRecord(value.raw_search_item)
  )
}

const isSearchResponse = (value: unknown): value is TradingViewSearchResponse => {
  if (!isRecord(value)) return false
  return (
    typeof value.search_url === 'string' &&
    typeof value.script_type === 'string' &&
    typeof value.total_results === 'number' &&
    Array.isArray(value.items) &&
    value.items.every(isSearchItem)
  )
}

const isSearchCacheEntry = (value: unknown): value is SearchCacheEntry => {
  if (!isRecord(value)) return false
  const request = value.request
  return (
    value.version === CACHE_VERSION &&
    typeof value.key === 'string' &&
    typeof value.savedAt === 'number' &&
    isRecord(request) &&
    typeof request.query === 'string' &&
    typeof request.scriptType === 'string' &&
    typeof request.sortMode === 'string' &&
    typeof request.pages === 'number' &&
    typeof request.limit === 'number' &&
    isSearchResponse(value.response)
  )
}

const readSearchCacheStore = (): SearchCacheStore => {
  const storage = getStorage()
  const parsed = safeParse<SearchCacheStore>(storage?.getItem(SEARCH_CACHE_KEY) ?? null)
  if (!parsed || parsed.version !== CACHE_VERSION || !isRecord(parsed.entries)) {
    return { version: CACHE_VERSION, entries: {} }
  }

  const now = Date.now()
  const entries = Object.fromEntries(
    Object.entries(parsed.entries).filter(([, entry]) => (
      isSearchCacheEntry(entry) &&
      now - entry.savedAt <= TRADINGVIEW_LIBRARY_SEARCH_CACHE_MAX_AGE_MS
    )),
  )
  return { version: CACHE_VERSION, entries }
}

const writeSearchCacheStore = (store: SearchCacheStore) => {
  safeWrite(SEARCH_CACHE_KEY, store)
}

export const loadTradingViewLibrarySearchCache = (
  request: Pick<SearchCacheRequest, 'query' | 'scriptType' | 'sortMode'>,
): TradingViewLibraryCachedSearch | null => {
  const entry = readSearchCacheStore().entries[
    searchCacheKey(request.query, request.scriptType, request.sortMode)
  ]
  if (!entry) return null

  const ageMs = Date.now() - entry.savedAt
  if (ageMs > TRADINGVIEW_LIBRARY_SEARCH_CACHE_MAX_AGE_MS) return null

  return {
    response: entry.response,
    savedAt: entry.savedAt,
    fresh: ageMs <= TRADINGVIEW_LIBRARY_SEARCH_CACHE_FRESH_MS,
    loadedPages: Math.max(1, Math.trunc(entry.request.pages)),
  }
}

export const saveTradingViewLibrarySearchCache = (
  request: SearchCacheRequest,
  response: TradingViewSearchResponse,
) => {
  const store = readSearchCacheStore()
  const key = searchCacheKey(request.query, request.scriptType, request.sortMode)
  store.entries[key] = {
    version: CACHE_VERSION,
    key,
    savedAt: Date.now(),
    request: {
      ...request,
      query: normalizeQuery(request.query),
      pages: Math.max(1, Math.trunc(request.pages)),
      limit: Math.max(1, Math.trunc(request.limit)),
    },
    response,
  }

  store.entries = Object.fromEntries(
    Object.entries(store.entries)
      .sort(([, left], [, right]) => right.savedAt - left.savedAt)
      .slice(0, MAX_SEARCH_CACHE_ENTRIES),
  )
  writeSearchCacheStore(store)
}

const isImportedScript = (value: unknown): value is TradingViewImportedScript => {
  if (!isRecord(value)) return false
  return (
    typeof value.script_id === 'string' &&
    typeof value.script_name === 'string' &&
    typeof value.external_id === 'string' &&
    typeof value.detail_url === 'string'
  )
}

export const loadTradingViewLibraryImportsCache = () => {
  const storage = getStorage()
  const parsed = safeParse<ImportsCacheStore>(storage?.getItem(IMPORTS_CACHE_KEY) ?? null)
  if (
    !parsed ||
    parsed.version !== CACHE_VERSION ||
    typeof parsed.savedAt !== 'number' ||
    Date.now() - parsed.savedAt > TRADINGVIEW_LIBRARY_IMPORTS_CACHE_MAX_AGE_MS ||
    !Array.isArray(parsed.items) ||
    !parsed.items.every(isImportedScript)
  ) {
    return []
  }
  return parsed.items
}

export const saveTradingViewLibraryImportsCache = (items: TradingViewImportedScript[]) => {
  safeWrite(IMPORTS_CACHE_KEY, {
    version: CACHE_VERSION,
    savedAt: Date.now(),
    items,
  } satisfies ImportsCacheStore)
}
