import { useCallback } from 'react'
import { api } from '../lib/api'
import ChartCanvas from './ChartCanvas'
import { useBotChartStore } from '../store/botChartStore'
import { useBotWorkspaceStore } from '../store/botWorkspaceStore'

type HistoryRequest = {
  earliestTime: number
  range: { from: number; to: number }
}

export default function BotChartPanel() {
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
  } = useBotChartStore()
  const { selectedBotId } = useBotWorkspaceStore()

  const handleRequestMoreHistory = useCallback(
    async ({ earliestTime }: HistoryRequest) => {
      if (!symbol || !timeframe) {
        return 0
      }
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

  const contextKey = selectedBotId ? `bot:${selectedBotId}:${symbol ?? ''}:${timeframe ?? ''}` : 'bot:none'

  if (!selectedBotId) {
    return (
      <div className="h-full w-full flex items-center justify-center text-sm text-muted-foreground">
        Select a bot to see its chart.
      </div>
    )
  }

  return (
    <ChartCanvas
      bars={bars}
      result={result}
      marketSyminfo={marketSyminfo}
      scriptMetadata={scriptMetadata}
      contextKey={contextKey}
      onRequestMoreHistory={handleRequestMoreHistory}
    />
  )
}
