export const HISTORY_LIMIT = 1000

export const getTimeframeMs = (tf: string): number => {
  const num = parseInt(tf) || 1
  const rawUnit = tf.replace(/\d/g, '')
  if (rawUnit === 'M') return num * 30 * 24 * 60 * 60 * 1000
  const unit = rawUnit.toLowerCase()
  switch (unit) {
    case 'm': return num * 60 * 1000
    case 'h': return num * 60 * 60 * 1000
    case 'd': return num * 24 * 60 * 60 * 1000
    case 'w': return num * 7 * 24 * 60 * 60 * 1000
    case 'mo':
    case 'mon':
    case 'month':
    case 'months':
      return num * 30 * 24 * 60 * 60 * 1000
    case '': return num * 60 * 1000
    default: return 60 * 1000
  }
}

export const normalizeRange = (range?: { from: number; to: number } | null) => {
  if (!range) return null
  if (!Number.isFinite(range.from) || !Number.isFinite(range.to)) return null
  const from = Math.min(range.from, range.to)
  const to = Math.max(range.from, range.to)
  return to > from ? { from, to } : null
}

export const estimateRangeHistoryLimit = (
  timeframe: string,
  range: { from: number; to: number },
  fallback: number,
) => {
  const timeframeMs = getTimeframeMs(timeframe)
  if (!Number.isFinite(timeframeMs) || timeframeMs <= 0) {
    return fallback
  }
  const estimatedBars = Math.ceil((range.to - range.from) / timeframeMs) + 4
  return Math.max(100, Math.max(fallback, estimatedBars))
}
