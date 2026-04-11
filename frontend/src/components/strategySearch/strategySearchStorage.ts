import type { StrategySelectorViewMode } from './strategySearchTypes'

const RECENT_STRATEGIES_STORAGE_KEY = 'pine_terminal_recent_strategy_selector_v1'
const SELECTOR_VIEW_MODE_STORAGE_KEY = 'pine_terminal_strategy_selector_view_v1'
const RECENT_STRATEGIES_LIMIT = 8

export const readRecentStrategyIds = () => {
  if (typeof window === 'undefined') return [] as string[]
  try {
    const raw = window.localStorage.getItem(RECENT_STRATEGIES_STORAGE_KEY)
    const parsed = raw ? JSON.parse(raw) : []
    if (!Array.isArray(parsed)) return []
    return parsed.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
  } catch {
    return []
  }
}

const writeRecentStrategyIds = (strategyIds: string[]) => {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(
      RECENT_STRATEGIES_STORAGE_KEY,
      JSON.stringify(strategyIds.slice(0, RECENT_STRATEGIES_LIMIT)),
    )
  } catch {
    // Ignore localStorage failures.
  }
}

export const rememberRecentStrategy = (strategyId: string) => {
  const previous = readRecentStrategyIds()
  const next = [strategyId, ...previous.filter((item) => item !== strategyId)]
  writeRecentStrategyIds(next)
}

export const readSelectorViewMode = (): StrategySelectorViewMode => {
  if (typeof window === 'undefined') return 'compact'
  try {
    const raw = window.localStorage.getItem(SELECTOR_VIEW_MODE_STORAGE_KEY)
    return raw === 'diagnostics' ? 'diagnostics' : 'compact'
  } catch {
    return 'compact'
  }
}

export const writeSelectorViewMode = (mode: StrategySelectorViewMode) => {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(SELECTOR_VIEW_MODE_STORAGE_KEY, mode)
  } catch {
    // Ignore localStorage failures.
  }
}
