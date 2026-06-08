import { useCallback, useEffect, useRef } from 'react'
import type { OhlcvBar } from '../store/appStore'
import { useAppEventsStore } from '../store/appEventsStore'
import { useBotChartStore } from '../store/botChartStore'
import { useBotWorkspaceStore } from '../store/botWorkspaceStore'
import { shallow } from 'zustand/shallow'
import { isBotWorkerMonitorStatus, readBotWorkerBar } from './botMarketDataControllerModel'
import { useBotExecutionDataRefresh } from './useBotExecutionDataRefresh'
import { useBotMarketStatRefresh } from './useBotMarketStatRefresh'
import { useBotRealtimeGatewaySubscription } from './useBotRealtimeGatewaySubscription'
import { useBotVisibleDataSync } from './useBotVisibleDataSync'
import { useBotMarketDataLoader } from './useBotMarketDataLoader'

export default function BotMarketDataController() {
  const { selectedBotId } = useBotWorkspaceStore(
    (state) => ({ selectedBotId: state.selectedBotId }),
    shallow
  )
  const { lastBotUpdate } = useAppEventsStore(
    (state) => ({ lastBotUpdate: state.lastBotUpdate }),
    shallow,
  )
  const {
    setLoadState,
    setSelectedBot,
    setLiveBoundaryTime,
    setSymbol,
    setTimeframe,
    setBars,
    setBarsMeta,
    setResult,
    applyBarUpdate,
    setMarketSyminfo,
    setMarketStat,
    activeSymbol,
    realtimeSessionId,
    setRealtimeSessionId,
    applyRealtimeDelta,
    applyRealtimeSnapshot,
    setScriptMetadata,
    setBotOrders,
    setBotFills,
    reset,
  } = useBotChartStore(
    (state) => ({
      setLoadState: state.setLoadState,
      setSelectedBot: state.setSelectedBot,
      setLiveBoundaryTime: state.setLiveBoundaryTime,
      setSymbol: state.setSymbol,
      setTimeframe: state.setTimeframe,
      setBars: state.setBars,
      setBarsMeta: state.setBarsMeta,
      setResult: state.setResult,
      applyBarUpdate: state.applyBarUpdate,
      setMarketSyminfo: state.setMarketSyminfo,
      setMarketStat: state.setMarketStat,
      activeSymbol: state.symbol,
      realtimeSessionId: state.realtimeSessionId,
      setRealtimeSessionId: state.setRealtimeSessionId,
      applyRealtimeDelta: state.applyRealtimeDelta,
      applyRealtimeSnapshot: state.applyRealtimeSnapshot,
      setScriptMetadata: state.setScriptMetadata,
      setBotOrders: state.setBotOrders,
      setBotFills: state.setBotFills,
      reset: state.reset,
    }),
    shallow
  )

  const sessionRef = useRef(realtimeSessionId)
  const stoppedRef = useRef(false)
  const loadRunRef = useRef(0)
  const {
    refreshExecutionData,
    scheduleExecutionDataRefresh,
  } = useBotExecutionDataRefresh({
    stoppedRef,
    setBotOrders,
    setBotFills,
  })
  useEffect(() => {
    sessionRef.current = realtimeSessionId
  }, [realtimeSessionId])

  const applyBotWorkerStatsUpdate = useCallback(
    (stats: Record<string, unknown> | null | undefined) => {
      const bar = readBotWorkerBar(stats, 'last_bar')
      if (!bar) return
      const confirmedBar = readBotWorkerBar(stats, 'last_confirmed_bar')
      applyBarUpdate({
        bar,
        confirmedBar: confirmedBar ?? undefined,
      })
    },
    [applyBarUpdate],
  )

  const refreshMarketStat = useBotMarketStatRefresh({
    activeSymbol,
    selectedBotId,
    stoppedRef,
    setMarketStat,
  })

  useBotVisibleDataSync({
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
  })

  const handleBarUpdate = useCallback(
    (update: { bar: OhlcvBar; is_new_bar: boolean; confirmed_bar?: OhlcvBar | null }) => {
      if (update.confirmed_bar) {
        applyBarUpdate({
          bar: update.bar,
          confirmedBar: update.confirmed_bar,
        })
        return
      }
      applyBarUpdate({ bar: update.bar })
    },
    [applyBarUpdate]
  )

  useBotRealtimeGatewaySubscription({
    realtimeSessionId,
    applyRealtimeDelta,
    applyRealtimeSnapshot,
    onBarUpdate: handleBarUpdate,
  })

  useBotMarketDataLoader({
    selectedBotId,
    sessionRef,
    stoppedRef,
    loadRunRef,
    setBars,
    setBarsMeta,
    setResult,
    setRealtimeSessionId,
    setMarketSyminfo,
    setMarketStat,
    setScriptMetadata,
    setSymbol,
    setTimeframe,
    setLoadState,
    setSelectedBot,
    setLiveBoundaryTime,
    setBotOrders,
    setBotFills,
    applyBotWorkerStatsUpdate,
    applyRealtimeSnapshot,
    reset,
  })

  useEffect(() => {
    if (!selectedBotId || !lastBotUpdate || lastBotUpdate.bot_id !== selectedBotId) return
    const current = useBotChartStore.getState().selectedBot
    if (current) {
      setSelectedBot({
        ...current,
        status: lastBotUpdate.status,
        stats: lastBotUpdate.stats as typeof current.stats,
        updated_at: lastBotUpdate.updated_at,
      })
    }
    if (isBotWorkerMonitorStatus(lastBotUpdate.status)) {
      applyBotWorkerStatsUpdate(lastBotUpdate.stats)
    }
    scheduleExecutionDataRefresh(selectedBotId)
  }, [
    applyBotWorkerStatsUpdate,
    lastBotUpdate,
    scheduleExecutionDataRefresh,
    selectedBotId,
    setSelectedBot,
  ])

  return null
}
