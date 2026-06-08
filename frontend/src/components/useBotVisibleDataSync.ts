import { useCallback, useEffect, useRef, type MutableRefObject } from 'react'
import { api } from '../lib/api'
import { buildRealtimeHistoryRequest } from '../lib/realtimeRequests'
import { timeframeToMs } from '../lib/timeframe'
import { mergeBars } from '../store/botChartStore.bars'
import { useBotChartStore } from '../store/botChartStore'
import type { BotChartState } from '../store/botChartStore.types'
import { useBotWorkspaceStore } from '../store/botWorkspaceStore'
import {
  VISIBLE_SYNC_HISTORY_LIMIT,
  VISIBLE_SYNC_INTERVAL_MS,
  VISIBLE_SYNC_MIN_HIDDEN_MS,
  isBotWorkerMonitorStatus,
  sortBarsByTime,
} from './botMarketDataControllerModel'

type UseBotVisibleDataSyncArgs = {
  selectedBotId: string | null
  stoppedRef: MutableRefObject<boolean>
  applyBotWorkerStatsUpdate: (stats: Record<string, unknown> | null | undefined) => void
  applyRealtimeSnapshot: BotChartState['applyRealtimeSnapshot']
  refreshExecutionData: (botId: string) => Promise<void>
  refreshMarketStat: (symbol: string | null) => Promise<void>
  setBars: BotChartState['setBars']
  setBarsMeta: BotChartState['setBarsMeta']
  setMarketSyminfo: BotChartState['setMarketSyminfo']
  setSelectedBot: BotChartState['setSelectedBot']
}

export function useBotVisibleDataSync({
  selectedBotId,
  stoppedRef,
  applyBotWorkerStatsUpdate,
  applyRealtimeSnapshot,
  refreshExecutionData,
  refreshMarketStat,
  setBars,
  setBarsMeta,
  setMarketSyminfo,
  setSelectedBot,
}: UseBotVisibleDataSyncArgs) {
  const visibleSyncInFlightRef = useRef<string | null>(null)
  const hiddenAtRef = useRef<number | null>(null)

  const refreshVisibleBotData = useCallback(
    async (reason: 'focus' | 'interval') => {
      const botId = useBotWorkspaceStore.getState().selectedBotId
      if (!botId || document.visibilityState === 'hidden') return

      const state = useBotChartStore.getState()
      const symbol = state.symbol
      const timeframe = state.timeframe
      if (!symbol || !timeframe || state.bars.length === 0) return

      const requestKey = `${botId}|${symbol}|${timeframe}`
      if (visibleSyncInFlightRef.current === requestKey) return

      const hiddenAt = hiddenAtRef.current
      const wasHiddenLongEnough =
        reason === 'focus' &&
        hiddenAt !== null &&
        Date.now() - hiddenAt >= VISIBLE_SYNC_MIN_HIDDEN_MS
      if (reason === 'focus' && hiddenAt !== null) {
        hiddenAtRef.current = null
      }
      if (reason === 'focus' && !wasHiddenLongEnough) {
        return
      }

      const timeframeMs = timeframeToMs(timeframe)
      const lastBarTime = state.bars[state.bars.length - 1]?.time
      const startTime =
        lastBarTime && timeframeMs ? Math.max(0, lastBarTime - timeframeMs) : undefined

      visibleSyncInFlightRef.current = requestKey
      try {
        const [dataRes, bots] = await Promise.all([
          api.getData(symbol, timeframe, startTime, undefined, VISIBLE_SYNC_HISTORY_LIMIT),
          api.listBots(),
        ])
        if (stoppedRef.current || useBotWorkspaceStore.getState().selectedBotId !== botId) return

        const latestBot = bots.find((item) => item.id === botId) ?? null
        if (latestBot) {
          setSelectedBot(latestBot)
          if (isBotWorkerMonitorStatus(latestBot.status)) {
            applyBotWorkerStatsUpdate(latestBot.stats as Record<string, unknown> | null | undefined)
          }
        }

        const afterState = useBotChartStore.getState()
        if (afterState.symbol !== symbol || afterState.timeframe !== timeframe) return

        const nextBars = sortBarsByTime(dataRes.bars || [])
        const mergedBars = mergeBars(afterState.bars, nextBars)
        setBars(mergedBars)
        setBarsMeta(symbol, timeframe)
        if (dataRes.syminfo) {
          setMarketSyminfo(dataRes.syminfo)
        }

        if (afterState.realtimeSessionId && mergedBars.length > 0) {
          const historyRes = await api.realtimeHistory(
            buildRealtimeHistoryRequest(afterState.realtimeSessionId, mergedBars),
          )
          if (stoppedRef.current || useBotWorkspaceStore.getState().selectedBotId !== botId) return
          const latestState = useBotChartStore.getState()
          if (
            latestState.realtimeSessionId === afterState.realtimeSessionId &&
            latestState.symbol === symbol &&
            latestState.timeframe === timeframe
          ) {
            applyRealtimeSnapshot(historyRes.snapshot)
          }
        }

        await refreshExecutionData(botId).catch(() => undefined)
        await refreshMarketStat(symbol).catch(() => undefined)
      } catch {
        // Visibility catch-up is opportunistic; the regular websocket/feed path keeps running.
      } finally {
        if (visibleSyncInFlightRef.current === requestKey) {
          visibleSyncInFlightRef.current = null
        }
      }
    },
    [
      applyBotWorkerStatsUpdate,
      applyRealtimeSnapshot,
      refreshExecutionData,
      refreshMarketStat,
      setBars,
      setBarsMeta,
      setMarketSyminfo,
      setSelectedBot,
      stoppedRef,
    ],
  )

  useEffect(() => {
    if (!selectedBotId) return

    const syncOnVisible = () => {
      if (document.visibilityState === 'hidden') {
        hiddenAtRef.current = Date.now()
        return
      }
      void refreshVisibleBotData('focus')
    }
    const syncOnFocus = () => {
      void refreshVisibleBotData('focus')
    }
    const markHiddenOnBlur = () => {
      hiddenAtRef.current = Date.now()
    }

    const interval = window.setInterval(() => {
      void refreshVisibleBotData('interval')
    }, VISIBLE_SYNC_INTERVAL_MS)

    document.addEventListener('visibilitychange', syncOnVisible)
    window.addEventListener('focus', syncOnFocus)
    window.addEventListener('blur', markHiddenOnBlur)

    return () => {
      window.clearInterval(interval)
      document.removeEventListener('visibilitychange', syncOnVisible)
      window.removeEventListener('focus', syncOnFocus)
      window.removeEventListener('blur', markHiddenOnBlur)
    }
  }, [refreshVisibleBotData, selectedBotId])
}
