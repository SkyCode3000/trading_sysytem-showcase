import { api } from './api'
import { estimateRangeHistoryLimit } from './backtestRunnerHistory'
import type { AppState } from '../store/appStore.state'
import type { OhlcvBar } from '../store/appStore.types'

type BacktestRange = { from: number; to: number }

interface LoadBacktestHistoryParams {
  state: AppState
  symbol: string
  timeframe: string
  requestedRange?: BacktestRange | null
  historyLimit: number
  signal: AbortSignal
  isCurrentRun: () => boolean
}

interface LoadedBacktestHistory {
  historyBars: OhlcvBar[]
  barsContextLength: number
}

export const shouldLoadBacktestHistory = (
  state: AppState,
  symbol: string,
  timeframe: string,
  requestedRange?: BacktestRange | null
) =>
  Boolean(requestedRange) ||
  state.barsSymbol !== symbol ||
  state.barsTimeframe !== timeframe ||
  state.bars.length === 0

export const loadBacktestHistory = async ({
  state,
  symbol,
  timeframe,
  requestedRange,
  historyLimit,
  signal,
  isCurrentRun,
}: LoadBacktestHistoryParams): Promise<LoadedBacktestHistory | null> => {
  let historyBars = state.bars
  let barsContextLength = state.bars.length

  if (requestedRange) {
    const rangeHistoryLimit = estimateRangeHistoryLimit(
      timeframe,
      requestedRange,
      historyLimit
    )
    const dataRes = await api.getData(
      symbol,
      timeframe,
      requestedRange.from,
      requestedRange.to,
      rangeHistoryLimit,
      { signal }
    )
    if (!isCurrentRun()) return null

    historyBars = (dataRes.bars || [])
      .filter((bar) => bar.time >= requestedRange.from && bar.time <= requestedRange.to)
      .slice()
      .sort((a, b) => a.time - b.time)
    if (historyBars.length === 0) {
      throw new Error('No historical bars found for the selected optimizer range.')
    }

    barsContextLength = historyBars.length
    state.setBars(historyBars)
    state.setBarsMeta(symbol, timeframe)
    state.setChartViewRange({
      from: historyBars[0].time,
      to: historyBars[historyBars.length - 1].time,
      fromIndex: 0,
      toIndex: historyBars.length - 1,
    })
    return { historyBars, barsContextLength }
  }

  if (shouldLoadBacktestHistory(state, symbol, timeframe)) {
    const dataRes = await api.getData(symbol, timeframe, undefined, undefined, historyLimit, {
      signal,
    })
    if (!isCurrentRun()) return null

    historyBars = (dataRes.bars || []).slice().sort((a, b) => a.time - b.time)
    barsContextLength = historyBars.length
    state.setBars(historyBars)
    state.setBarsMeta(symbol, timeframe)
  }

  return { historyBars, barsContextLength }
}
