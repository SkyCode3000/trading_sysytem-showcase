import type { ScriptSelectorViewMode } from './scriptSearchTypes'

const RECENT_SCRIPTS_STORAGE_KEY = 'pine_terminal_recent_script_selector_v1'
const SELECTOR_VIEW_MODE_STORAGE_KEY = 'pine_terminal_script_selector_view_v1'
const RECENT_SCRIPTS_LIMIT = 8

export const readRecentScriptIds = () => {
  if (typeof window === 'undefined') return [] as string[]
  try {
    const raw = window.localStorage.getItem(RECENT_SCRIPTS_STORAGE_KEY)
    const parsed = raw ? JSON.parse(raw) : []
    if (!Array.isArray(parsed)) return []
    return parsed.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
  } catch {
    return []
  }
}

const writeRecentScriptIds = (scriptIds: string[]) => {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(
      RECENT_SCRIPTS_STORAGE_KEY,
      JSON.stringify(scriptIds.slice(0, RECENT_SCRIPTS_LIMIT)),
    )
  } catch {
    // Ignore localStorage failures.
  }
}

export const rememberRecentScript = (scriptId: string) => {
  const previous = readRecentScriptIds()
  const next = [scriptId, ...previous.filter((item) => item !== scriptId)]
  writeRecentScriptIds(next)
}

export const readSelectorViewMode = (): ScriptSelectorViewMode => {
  if (typeof window === 'undefined') return 'compact'
  try {
    const raw = window.localStorage.getItem(SELECTOR_VIEW_MODE_STORAGE_KEY)
    return raw === 'diagnostics' ? 'diagnostics' : 'compact'
  } catch {
    return 'compact'
  }
}

export const writeSelectorViewMode = (mode: ScriptSelectorViewMode) => {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(SELECTOR_VIEW_MODE_STORAGE_KEY, mode)
  } catch {
    // Ignore localStorage failures.
  }
}
