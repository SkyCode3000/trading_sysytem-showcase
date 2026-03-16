import { Suspense, lazy, useCallback } from 'react'
import { shallow } from 'zustand/shallow'
import { api } from '../lib/api'
import type { OhlcvBar } from '../store/appStore'
import { useBotChartStore } from '../store/botChartStore'
import { useBotWorkspaceStore } from '../store/botWorkspaceStore'

const ChartCanvas = lazy(() => import('./ChartCanvas'))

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

export default function BotChartPanel() {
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
  } = useBotChartStore(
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
  const { selectedBotId } = useBotWorkspaceStore(
    (state) => ({ selectedBotId: state.selectedBotId }),
    shallow
  )

  const handleRequestMoreHistory = useCallback(
    async ({ earliestTime }: HistoryRequest) => {
      if (!symbol || !timeframe) {
        return 0
      }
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
            const currentBars = useBotChartStore.getState().bars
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
          const currentBars = useBotChartStore.getState().bars
          const { merged, shift } = mergeBarsWithShift(currentBars, newBars)
          setBars(merged)
          return shift
        }
        return newBars.length
      } catch {
        return 0
      }
    },
    [symbol, timeframe, setBars, realtimeSessionId, applyRealtimeSnapshot]
  )

  const contextKey = selectedBotId ? `bot:${selectedBotId}:${symbol ?? ''}:${timeframe ?? ''}` : 'bot:none'

  if (!selectedBotId) {
    return (
      <div className="surface-grid flex h-full w-full items-center justify-center bg-[linear-gradient(180deg,hsl(var(--background)/0.72),hsl(var(--surface))/0.82)] px-6 text-center">
        <div className="max-w-md">
          <div className="section-kicker">Awaiting selection</div>
          <div className="mt-2 text-2xl font-semibold text-foreground">Select a bot to open its live chart</div>
          <div className="mt-3 text-sm text-muted-foreground">
            Market data, overlays and position context will appear here once a bot is selected from the left panel.
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="h-full w-full overflow-hidden">
      <Suspense
        fallback={
          <div className="flex h-full w-full items-center justify-center text-sm text-muted-foreground">
            Loading chart engine...
          </div>
        }
      >
        <ChartCanvas
          bars={bars}
          result={result}
          marketSyminfo={marketSyminfo}
          scriptMetadata={scriptMetadata}
          contextKey={contextKey}
          onRequestMoreHistory={handleRequestMoreHistory}
        />
      </Suspense>
    </div>
  )
}
