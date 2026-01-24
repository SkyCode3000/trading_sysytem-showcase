export type StrategyHistoryEntry = {
  id: string
  strategyId: string | null
  name: string
  version?: number | null
  createdAt: number
  code: string
}

const STORAGE_KEY = 'pine_editor_history_v1'
const MAX_ENTRIES = 50

const buildKey = (strategyId: string | null, name?: string | null) => {
  if (strategyId) return `strategy:${strategyId}`
  const safeName = (name || 'unsaved').trim().toLowerCase().replace(/\s+/g, '-')
  return `draft:${safeName || 'unsaved'}`
}

const readStore = (): Record<string, StrategyHistoryEntry[]> => {
  if (typeof window === 'undefined') return {}
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw)
    return typeof parsed === 'object' && parsed ? parsed : {}
  } catch {
    return {}
  }
}

const writeStore = (store: Record<string, StrategyHistoryEntry[]>) => {
  if (typeof window === 'undefined') return
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(store))
}

const createId = () => `hist_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`

export const listHistoryEntries = (strategyId: string | null, name?: string | null) => {
  const store = readStore()
  return store[buildKey(strategyId, name)] ?? []
}

export const addHistoryEntry = (entry: {
  strategyId: string | null
  name: string
  version?: number | null
  code: string
}) => {
  const store = readStore()
  const key = buildKey(entry.strategyId, entry.name)
  const current = store[key] ?? []
  const last = current[0]
  if (last && last.code === entry.code) return current

  const nextEntry: StrategyHistoryEntry = {
    id: createId(),
    strategyId: entry.strategyId,
    name: entry.name,
    version: entry.version ?? null,
    createdAt: Date.now(),
    code: entry.code,
  }
  const next = [nextEntry, ...current].slice(0, MAX_ENTRIES)
  store[key] = next
  writeStore(store)
  return next
}

export const buildHistoryLabel = (entry: StrategyHistoryEntry) => {
  const date = new Date(entry.createdAt)
  const stamp = `${date.toLocaleDateString()} ${date.toLocaleTimeString()}`
  const versionLabel = entry.version ? `v${entry.version}` : 'draft'
  return `${versionLabel} - ${stamp}`
}
