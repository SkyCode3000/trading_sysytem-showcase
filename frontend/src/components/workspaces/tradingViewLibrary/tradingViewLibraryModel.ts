export const TRADINGVIEW_PAGE_SIZE = 24
export const TRADINGVIEW_MAX_PAGES = 10

export type ImportActionMode = 'library' | 'studio'
export type TradingViewScriptType = 'strategy' | 'indicator' | 'library' | 'all'
export type TradingViewSortMode = 'default' | 'recent'
export type TradingViewImportingState = {
  externalId: string
  mode: ImportActionMode
} | null
export type TradingViewPreviewLightboxState = {
  src: string
  alt: string
} | null

export const formatCount = (value?: number | null) => {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return '0'
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(value >= 10_000_000 ? 0 : 1)}M`
  if (value >= 1_000) return `${(value / 1_000).toFixed(value >= 10_000 ? 0 : 1)}K`
  return String(Math.round(value))
}

export const formatDate = (value?: number | null) => {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return 'n/a'
  return new Date(value).toLocaleDateString([], {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  })
}

export const isCompileCheckActive = (status?: string | null) => {
  const normalized = status?.trim().toLowerCase()
  return normalized === 'queued' || normalized === 'pending' || normalized === 'running'
}
