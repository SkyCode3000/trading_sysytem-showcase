export const estimateLogicalIndexForTimeMs = (
  timeMs: number,
  barTimestamps: readonly number[]
): number | null => {
  if (!Number.isFinite(timeMs) || barTimestamps.length === 0) return null

  let low = 0
  let high = barTimestamps.length - 1
  while (low <= high) {
    const mid = Math.floor((low + high) / 2)
    const midTime = barTimestamps[mid]
    if (midTime === timeMs) return mid
    if (midTime < timeMs) low = mid + 1
    else high = mid - 1
  }

  const rightIndex = low
  const leftIndex = rightIndex - 1
  if (leftIndex < 0) {
    if (barTimestamps.length === 1) return 0
    const span = barTimestamps[1] - barTimestamps[0]
    if (!Number.isFinite(span) || span <= 0) return 0
    return (timeMs - barTimestamps[0]) / span
  }
  if (rightIndex >= barTimestamps.length) {
    if (barTimestamps.length === 1) return 0
    const lastIndex = barTimestamps.length - 1
    const span = barTimestamps[lastIndex] - barTimestamps[lastIndex - 1]
    if (!Number.isFinite(span) || span <= 0) return lastIndex
    return lastIndex + (timeMs - barTimestamps[lastIndex]) / span
  }

  const leftTime = barTimestamps[leftIndex]
  const rightTime = barTimestamps[rightIndex]
  const span = rightTime - leftTime
  if (!Number.isFinite(span) || span <= 0) return leftIndex
  return leftIndex + (timeMs - leftTime) / span
}
