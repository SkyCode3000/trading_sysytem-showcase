import type { OhlcvBar } from '../store/appStore'
import { normalizeTimeframe, timeframeToMs } from './timeframe'

export type HistoryMergeFailureReason =
  | 'empty'
  | 'overlap_only'
  | 'boundary_gap'

export type HistoryMergeResult =
  | {
      status: 'loaded'
      added: number
      merged: OhlcvBar[]
    }
  | {
      status: 'empty' | 'invalid'
      added: 0
      merged: OhlcvBar[]
      reason: HistoryMergeFailureReason
    }

const normalizeBars = (bars: OhlcvBar[]) => {
  if (bars.length <= 1) return bars.slice()
  const uniqueByTime = new Map<number, OhlcvBar>()
  bars.forEach((bar) => {
    if (Number.isFinite(bar.time)) {
      uniqueByTime.set(bar.time, bar)
    }
  })
  return Array.from(uniqueByTime.values()).sort((left, right) => left.time - right.time)
}

const resolveFixedTimeframeMs = (timeframe?: string | null) => {
  if (!timeframe) return null
  const normalized = normalizeTimeframe(timeframe)
  if (normalized.endsWith('M') || /t$/i.test(normalized)) {
    return null
  }
  return timeframeToMs(normalized)
}

const extractBoundaryConnectedBars = (
  bars: OhlcvBar[],
  earliestTime: number,
  timeframeMs: number
) => {
  const barsByTime = new Map<number, OhlcvBar>()
  bars.forEach((bar) => barsByTime.set(bar.time, bar))
  const connected: OhlcvBar[] = []
  let cursor = earliestTime - timeframeMs
  while (barsByTime.has(cursor)) {
    connected.push(barsByTime.get(cursor)!)
    cursor -= timeframeMs
  }
  return connected.reverse()
}

export const mergePrependedHistory = (
  existing: OhlcvBar[],
  incoming: OhlcvBar[],
  options?: { timeframe?: string | null }
): HistoryMergeResult => {
  const normalizedExisting = normalizeBars(existing)
  const normalizedIncoming = normalizeBars(incoming)

  if (normalizedIncoming.length === 0) {
    return {
      status: 'empty',
      added: 0,
      merged: normalizedExisting,
      reason: 'empty',
    }
  }

  if (normalizedExisting.length === 0) {
    return {
      status: 'loaded',
      added: normalizedIncoming.length,
      merged: normalizedIncoming,
    }
  }

  const earliestTime = normalizedExisting[0].time
  const olderIncoming = normalizedIncoming.filter((bar) => bar.time < earliestTime)
  if (olderIncoming.length === 0) {
    return {
      status: 'invalid',
      added: 0,
      merged: normalizedExisting,
      reason: 'overlap_only',
    }
  }

  const timeframeMs = resolveFixedTimeframeMs(options?.timeframe)
  if (timeframeMs) {
    const connectedIncoming = extractBoundaryConnectedBars(
      olderIncoming,
      earliestTime,
      timeframeMs
    )
    if (connectedIncoming.length === 0) {
      return {
        status: 'invalid',
        added: 0,
        merged: normalizedExisting,
        reason: 'boundary_gap',
      }
    }
    return {
      status: 'loaded',
      added: connectedIncoming.length,
      merged: [...connectedIncoming, ...normalizedExisting],
    }
  }

  return {
    status: 'loaded',
    added: olderIncoming.length,
    merged: [...olderIncoming, ...normalizedExisting],
  }
}
