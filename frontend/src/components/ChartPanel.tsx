import { useCallback } from 'react'
import { api } from '../lib/api'
import ChartCanvas from './ChartCanvas'
import { useAppStore } from '../store/appStore'
import { shallow } from 'zustand/shallow'

type HistoryRequest = {
  earliestTime: number
  range: { from: number; to: number }
}

export default function ChartPanel() {
  const {
    bars,
    result,
    scriptMetadata,
    symbol,
    timeframe,
    prependBars,
    marketSyminfo,
    realtimeSessionId,
    applyRealtimeSnapshot,
  } = useAppStore(
    (state) => ({
      bars: state.bars,
      result: state.result,
      scriptMetadata: state.scriptMetadata,
      symbol: state.symbol,
      timeframe: state.timeframe,
      prependBars: state.prependBars,
      marketSyminfo: state.marketSyminfo,
      realtimeSessionId: state.realtimeSessionId,
      applyRealtimeSnapshot: state.applyRealtimeSnapshot,
    }),
    shallow
  )

  const handleRequestMoreHistory = useCallback(
    async ({ earliestTime }: HistoryRequest) => {
      const endTime = earliestTime - 1
      try {
        const dataRes = await api.getData(symbol, timeframe, undefined, endTime, 1000)
        const newBars = dataRes.bars || []
        if (newBars.length > 0) {
          prependBars(newBars)
          if (realtimeSessionId) {
            const historyRes = await api.realtimeHistory({
              session_id: realtimeSessionId,
              history: newBars,
            })
            applyRealtimeSnapshot(historyRes.snapshot)
          }
        }
        return newBars.length
      } catch {
        return 0
      }
    },
    [symbol, timeframe, prependBars, realtimeSessionId, applyRealtimeSnapshot]
  )

  return (
    <ChartCanvas
      bars={bars}
      result={result}
      marketSyminfo={marketSyminfo}
      scriptMetadata={scriptMetadata}
      contextKey={`${symbol}:${timeframe}`}
      onRequestMoreHistory={handleRequestMoreHistory}
    />
  )
}
