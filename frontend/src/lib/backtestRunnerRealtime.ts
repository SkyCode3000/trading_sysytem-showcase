import { api } from './api'
import { getTimeframeMs } from './backtestRunnerHistory'
import { mergePerformance } from './backtestRunnerResult'
import { buildRealtimeStartRequest } from './realtimeRequests'
import { useAppStore } from '../store/appStore'
import type { AppState } from '../store/appStore.state'
import type { OhlcvBar } from '../store/appStore.types'

type BacktestRange = { from: number; to: number }

interface StartRealtimeAfterBacktestParams {
  state: AppState
  irId: string
  symbol: string
  timeframe: string
  backtestRange?: BacktestRange
  historyBars: OhlcvBar[]
  inputs: Record<string, unknown>
  strategySettings?: Record<string, unknown>
  isCurrentRun: () => boolean
}

const loadMissingRealtimeBars = async (
  symbol: string,
  timeframe: string,
  historyBars: OhlcvBar[],
  isCurrentRun: () => boolean
) => {
  const lastBarTime = historyBars[historyBars.length - 1].time
  const now = Date.now()
  const tfMs = getTimeframeMs(timeframe)
  const expectedBars = Math.floor((now - lastBarTime) / tfMs)

  if (expectedBars <= 1) return historyBars

  try {
    const gapRes = await api.getData(
      symbol,
      timeframe,
      lastBarTime + tfMs,
      now,
      expectedBars + 1
    )
    if (!isCurrentRun()) return null

    const gapBars = (gapRes.bars || []).filter((bar) => bar.time > lastBarTime)
    if (gapBars.length === 0) return historyBars
    return [...historyBars, ...gapBars].sort((a, b) => a.time - b.time)
  } catch (err) {
    console.warn('[backtestRunner] Failed to fetch missing bars:', err)
    return historyBars
  }
}

export const startRealtimeAfterBacktest = async ({
  state,
  irId,
  symbol,
  timeframe,
  backtestRange,
  historyBars,
  inputs,
  strategySettings,
  isCurrentRun,
}: StartRealtimeAfterBacktestParams) => {
  if (historyBars.length === 0) return true

  const realtimeHistoryBars = await loadMissingRealtimeBars(
    symbol,
    timeframe,
    historyBars,
    isCurrentRun
  )
  if (!realtimeHistoryBars) return false

  if (realtimeHistoryBars !== historyBars) {
    state.setBars(realtimeHistoryBars)
  }
  if (!isCurrentRun()) return false

  const realtimeRes = await api.realtimeStart(buildRealtimeStartRequest({
    irId,
    symbol,
    timeframe,
    range: backtestRange,
    historyLimit: realtimeHistoryBars.length,
    inputs,
    strategySettings,
  }))
  if (!isCurrentRun()) {
    api.realtimeStop(realtimeRes.session_id).catch(() => {})
    return false
  }

  state.setRealtimeSessionId(realtimeRes.session_id)
  state.applyRealtimeSnapshot(realtimeRes.snapshot)
  if (realtimeRes.performance) {
    const latest = useAppStore.getState().result
    if (latest) {
      state.setResult({
        ...latest,
        performance: mergePerformance(latest.performance, realtimeRes.performance),
      })
    }
  }

  return true
}
