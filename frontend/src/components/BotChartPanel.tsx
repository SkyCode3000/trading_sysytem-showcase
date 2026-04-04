import { Suspense, lazy, useCallback } from 'react'
import { shallow } from 'zustand/shallow'
import { api } from '../lib/api'
import { mergePrependedHistory } from '../lib/historyPaging'
import { timeframeToMs } from '../lib/timeframe'
import { useBotChartStore } from '../store/botChartStore'
import { useBotWorkspaceStore } from '../store/botWorkspaceStore'
import type { HistoryLoadResult, HistoryRequest } from './chartCanvas/types'

const ChartCanvas = lazy(() => import('./ChartCanvas'))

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
    async ({ earliestTime }: HistoryRequest): Promise<HistoryLoadResult> => {
      if (!symbol || !timeframe) {
        return { kind: 'rejected' }
      }
      const endTime = earliestTime - 1
      const timeframeMs = timeframeToMs(timeframe)
      const requestHistoryBatch = async () => {
        const primaryRes = await api.getData(symbol, timeframe, undefined, endTime, 1000)
        const currentBars = useBotChartStore.getState().bars
        const primaryMerge = mergePrependedHistory(currentBars, primaryRes.bars || [], { timeframe })
        if (
          primaryMerge.status !== 'invalid' ||
          !timeframeMs ||
          timeframe.endsWith('M')
        ) {
          return primaryMerge
        }

        const startTime = endTime - timeframeMs * 1000
        const fallbackRes = await api.getData(symbol, timeframe, startTime, endTime, 1000)
        return mergePrependedHistory(useBotChartStore.getState().bars, fallbackRes.bars || [], {
          timeframe,
        })
      }
      try {
        if (realtimeSessionId) {
          const mergeResult = await requestHistoryBatch()
          if (mergeResult.status === 'invalid') {
            return { kind: 'rejected' }
          }
          if (mergeResult.status === 'empty') {
            return { kind: 'exhausted' }
          }
          const historyRes = await api.realtimeHistory({
            session_id: realtimeSessionId,
            history: mergeResult.merged,
          })
          setBars(mergeResult.merged)
          applyRealtimeSnapshot(historyRes.snapshot)
          return { kind: 'loaded', added: mergeResult.added }
        }

        const mergeResult = await requestHistoryBatch()
        if (mergeResult.status === 'invalid') {
          return { kind: 'rejected' }
        }
        if (mergeResult.status === 'loaded') {
          setBars(mergeResult.merged)
          return { kind: 'loaded', added: mergeResult.added }
        }
        return { kind: 'exhausted' }
      } catch {
        return { kind: 'rejected' }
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
