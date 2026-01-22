import { useCallback } from 'react'
import { api } from '../lib/api'
import ChartCanvas from './ChartCanvas'
import { useAppStore } from '../store/appStore'
import { shallow } from 'zustand/shallow'
import type { OhlcvBar } from '../store/appStore'

type HistoryRequest = {
  earliestTime: number
  range: { from: number; to: number }
}

const mergeBars = (existing: OhlcvBar[], incoming: OhlcvBar[]): OhlcvBar[] => {
  if (incoming.length === 0) return existing.slice()
  const map = new Map<number, OhlcvBar>()
  existing.forEach((bar) => map.set(bar.time, bar))
  incoming.forEach((bar) => map.set(bar.time, bar))
  return Array.from(map.values()).sort((a, b) => a.time - b.time)
}

const mergeBarsWithShift = (existing: OhlcvBar[], incoming: OhlcvBar[]) => {
  const previousFirstTime = existing[0]?.time ?? null
  const merged = mergeBars(existing, incoming)
  if (!previousFirstTime) {
    return { merged, shift: 0 }
  }
  const shiftIndex = merged.findIndex((bar) => bar.time === previousFirstTime)
  if (shiftIndex > 0) {
    return { merged, shift: shiftIndex }
  }
  const fallbackShift = Math.max(merged.length - existing.length, 0)
  return { merged, shift: fallbackShift }
}

export default function ChartPanel() {
  const {
    bars,
    result,
    scriptMetadata,
    symbol,
    timeframe,
    setBars,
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
      setBars: state.setBars,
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
        if (realtimeSessionId) {
          const historyRes = await api.realtimeHistory({
            session_id: realtimeSessionId,
            end_time: endTime,
            limit: 1000,
          })
          const newBars = historyRes.bars || []
          if (newBars.length > 0) {
            const currentBars = useAppStore.getState().bars
            const { merged, shift } = mergeBarsWithShift(currentBars, newBars)
            setBars(merged)
            applyRealtimeSnapshot(historyRes.snapshot)
            return shift
          }
          return 0
        }

        const dataRes = await api.getData(symbol, timeframe, undefined, endTime, 1000)
        const newBars = dataRes.bars || []
        if (newBars.length > 0) {
          const currentBars = useAppStore.getState().bars
          const { merged, shift } = mergeBarsWithShift(currentBars, newBars)
          setBars(merged)
          return shift
        }
        return 0
      } catch {
        return 0
      }
    },
    [symbol, timeframe, setBars, realtimeSessionId, applyRealtimeSnapshot]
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
