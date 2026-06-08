import { useCallback, useEffect, useRef, type MutableRefObject } from 'react'
import { api } from '../lib/api'
import { useBotChartStore } from '../store/botChartStore'
import type { BotChartState } from '../store/botChartStore.types'
import { useBotWorkspaceStore } from '../store/botWorkspaceStore'
import {
  EXECUTION_DATA_REFRESH_MIN_MS,
  buildExecutionHistoryOptions,
} from './botMarketDataControllerModel'

type UseBotExecutionDataRefreshArgs = {
  stoppedRef: MutableRefObject<boolean>
  setBotOrders: BotChartState['setBotOrders']
  setBotFills: BotChartState['setBotFills']
}

export function useBotExecutionDataRefresh({
  stoppedRef,
  setBotOrders,
  setBotFills,
}: UseBotExecutionDataRefreshArgs) {
  const executionRefreshTimerRef = useRef<number | null>(null)
  const executionRefreshPendingBotRef = useRef<string | null>(null)
  const lastExecutionRefreshAtRef = useRef(0)

  useEffect(
    () => () => {
      if (executionRefreshTimerRef.current !== null) {
        window.clearTimeout(executionRefreshTimerRef.current)
        executionRefreshTimerRef.current = null
      }
    },
    [],
  )

  const refreshExecutionData = useCallback(
    async (botId: string) => {
      if (useBotWorkspaceStore.getState().selectedBotId !== botId) return
      const options = buildExecutionHistoryOptions(useBotChartStore.getState().liveBoundaryTime)
      const [orders, fills] = await Promise.all([
        api.listBotOrders(botId, options),
        api.listBotFills(botId, options),
      ])
      if (stoppedRef.current || useBotWorkspaceStore.getState().selectedBotId !== botId) return
      setBotOrders(orders)
      setBotFills(fills)
    },
    [setBotFills, setBotOrders, stoppedRef],
  )

  const scheduleExecutionDataRefresh = useCallback(
    (botId: string) => {
      executionRefreshPendingBotRef.current = botId
      if (executionRefreshTimerRef.current !== null) return
      const elapsed = Date.now() - lastExecutionRefreshAtRef.current
      const delay = Math.max(0, EXECUTION_DATA_REFRESH_MIN_MS - elapsed)
      executionRefreshTimerRef.current = window.setTimeout(() => {
        executionRefreshTimerRef.current = null
        const pendingBotId = executionRefreshPendingBotRef.current
        executionRefreshPendingBotRef.current = null
        if (!pendingBotId || stoppedRef.current) return
        lastExecutionRefreshAtRef.current = Date.now()
        void refreshExecutionData(pendingBotId).catch(() => undefined)
      }, delay)
    },
    [refreshExecutionData, stoppedRef],
  )

  return {
    refreshExecutionData,
    scheduleExecutionDataRefresh,
  }
}
