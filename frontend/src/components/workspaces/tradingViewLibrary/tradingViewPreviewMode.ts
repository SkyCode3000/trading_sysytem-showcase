export const TRADINGVIEW_PREVIEW_SHOWCASE_STORAGE_KEY =
  'pine_tradingview_preview_showcase'
export const GRID_OPTIMIZER_SHOWCASE_STORAGE_KEY = 'pine_grid_optimizer_showcase'

export const isTradingViewPreviewShowcaseEnabled = () => {
  if (typeof window === 'undefined') return false
  return (
    window.localStorage.getItem(TRADINGVIEW_PREVIEW_SHOWCASE_STORAGE_KEY) === '1' ||
    window.localStorage.getItem(GRID_OPTIMIZER_SHOWCASE_STORAGE_KEY) === '1'
  )
}

export const tradingViewPreviewVariant = (): 'original' | 'themed' =>
  isTradingViewPreviewShowcaseEnabled() ? 'themed' : 'original'
