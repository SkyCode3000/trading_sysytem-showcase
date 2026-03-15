type PerfBucket = {
  count: number
  totalMs: number
  maxMs: number
  lastMs: number
}

type PerfStore = {
  buckets: Record<string, PerfBucket>
}

declare global {
  interface Window {
    __pineChartPerf?: PerfStore
  }
}

const getStore = (): PerfStore | null => {
  if (typeof window === 'undefined') return null
  const current = window.__pineChartPerf
  if (current) return current
  const next: PerfStore = { buckets: {} }
  window.__pineChartPerf = next
  return next
}

export const recordChartPerf = (name: string, durationMs: number): void => {
  const store = getStore()
  if (!store || !Number.isFinite(durationMs)) return
  const existing = store.buckets[name]
  if (existing) {
    existing.count += 1
    existing.totalMs += durationMs
    existing.lastMs = durationMs
    if (durationMs > existing.maxMs) existing.maxMs = durationMs
    return
  }
  store.buckets[name] = {
    count: 1,
    totalMs: durationMs,
    maxMs: durationMs,
    lastMs: durationMs,
  }
}

