export type StrategyTradeDirection = 'long' | 'short'

export const STRATEGY_TRADE_DEFAULT_EXIT_TEXT = 'Close entry(s) order'
export const STRATEGY_TRADE_DEFAULT_EXIT_MARKER_TEXT = 'Close entry(s)\norder'
export const STRATEGY_TRADE_OPEN_TEXT = 'Open trade'

export const normalizeStrategyTradeDirection = (value?: string | null): StrategyTradeDirection => {
  const normalized = value?.trim().toLowerCase() ?? ''
  return normalized.includes('short') ? 'short' : 'long'
}

export const firstNonEmptyStrategyText = (...values: Array<string | null | undefined>): string | null => {
  for (const value of values) {
    const trimmed = value?.trim()
    if (trimmed) return trimmed
  }
  return null
}

export const formatStrategyEntrySignal = ({
  direction,
  entryComment,
  entryId,
}: {
  direction?: string | null
  entryComment?: string | null
  entryId?: string | null
}): string => {
  const fallback = normalizeStrategyTradeDirection(direction) === 'short' ? 'Short' : 'Long'
  return firstNonEmptyStrategyText(entryComment, entryId, fallback) ?? fallback
}

export const formatStrategyExitSignal = ({
  exitComment,
  exitId,
  marker = false,
}: {
  exitComment?: string | null
  exitId?: string | null
  marker?: boolean
}): string => {
  const fallback = marker ? STRATEGY_TRADE_DEFAULT_EXIT_MARKER_TEXT : STRATEGY_TRADE_DEFAULT_EXIT_TEXT
  return firstNonEmptyStrategyText(exitComment, exitId, fallback) ?? fallback
}

export const formatStrategyTradeQuantity = (quantity?: number | null): string | null => {
  if (!Number.isFinite(quantity)) return null
  const absoluteQuantity = Math.abs(quantity!)
  if (absoluteQuantity === 0) return '0'
  if (absoluteQuantity >= 1_000_000) {
    return absoluteQuantity.toPrecision(7).replace(/0+$/, '').replace(/\.$/, '')
  }
  const fixed = absoluteQuantity.toFixed(8).replace(/0+$/, '').replace(/\.$/, '')
  if (fixed !== '0') return fixed
  return absoluteQuantity.toExponential(2)
}
