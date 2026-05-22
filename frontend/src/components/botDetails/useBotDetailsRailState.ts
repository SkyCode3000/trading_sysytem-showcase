import { useCallback, useEffect, useMemo, useState } from 'react'
import { shallow } from 'zustand/shallow'
import {
  api,
  type BotFillRecord,
  type BotLogRecord,
  type BotOrderRecord,
  type BotResponse,
} from '../../lib/api'
import { loadScriptsByIds } from '../../lib/scriptCatalog'
import { useAppEventsStore } from '../../store/appEventsStore'
import { useBotChartStore } from '../../store/botChartStore'
import { useBotWorkspaceStore } from '../../store/botWorkspaceStore'
import type { BotChartOrderLevel } from '../chartCanvas/types'
import { isBotStats, type BotDetailsTab } from './botDetailsTypes'

const isStaleOrderError = (message: string) => {
  const normalized = message.toLowerCase()
  return (
    normalized.includes('order not found') ||
    normalized.includes('no longer active') ||
    normalized.includes('not modifiable') ||
    normalized.includes('no remaining quantity')
  )
}

export function useBotDetailsRailState() {
  const { selectedBotId } = useBotWorkspaceStore(
    (state) => ({ selectedBotId: state.selectedBotId }),
    shallow,
  )
  const { lastBotUpdate } = useAppEventsStore(
    (state) => ({ lastBotUpdate: state.lastBotUpdate }),
    shallow,
  )

  const [bots, setBots] = useState<BotResponse[]>([])
  const [scriptNames, setScriptNames] = useState<Record<string, string>>({})
  const [botOrders, setBotOrders] = useState<BotOrderRecord[]>([])
  const [botFills, setBotFills] = useState<BotFillRecord[]>([])
  const [botLogs, setBotLogs] = useState<BotLogRecord[]>([])
  const [isLoading, setIsLoading] = useState(false)
  const [cancelingOrderId, setCancelingOrderId] = useState<string | null>(null)
  const [modifyingLevelId, setModifyingLevelId] = useState<string | null>(null)
  const [isClosingPosition, setIsClosingPosition] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [activeTab, setActiveTab] = useState<BotDetailsTab>('overview')

  const loadDetails = useCallback(async (botId: string) => {
    setIsLoading(true)
    setError(null)
    try {
      const [list, orders, fills, logs] = await Promise.all([
        api.listBots(),
        api.listBotOrders(botId),
        api.listBotFills(botId),
        api.listBotLogs(botId),
      ])
      const scriptIds = list
        .map((bot) => bot.script_id)
        .filter((scriptId): scriptId is string => Boolean(scriptId))
      const scripts = await loadScriptsByIds(scriptIds).catch(() => [])
      setBots(list)
      setBotOrders(orders)
      setBotFills(fills)
      setBotLogs(logs)
      useBotChartStore.getState().setBotOrders(orders)
      useBotChartStore.getState().setBotFills(fills)
      setScriptNames(Object.fromEntries(scripts.map((script) => [script.id, script.name])))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load bot details')
    } finally {
      setIsLoading(false)
    }
  }, [])

  useEffect(() => {
    if (!selectedBotId) {
      setBots([])
      setScriptNames({})
      setBotOrders([])
      setBotFills([])
      setBotLogs([])
      setError(null)
      setActiveTab('overview')
      return
    }
    setActiveTab('overview')
    void loadDetails(selectedBotId)
  }, [loadDetails, selectedBotId])

  useEffect(() => {
    if (!lastBotUpdate || !selectedBotId || lastBotUpdate.bot_id !== selectedBotId) return
    setBots((previous) =>
      previous.map((bot) =>
        bot.id === lastBotUpdate.bot_id
          ? {
              ...bot,
              status: lastBotUpdate.status,
              stats: (isBotStats(lastBotUpdate.stats) ? lastBotUpdate.stats : null) ?? bot.stats,
              updated_at: lastBotUpdate.updated_at,
            }
          : bot,
      ),
    )
  }, [lastBotUpdate, selectedBotId])

  const selectedBot = useMemo(
    () => bots.find((bot) => bot.id === selectedBotId) ?? null,
    [bots, selectedBotId],
  )

  const selectedScriptName = useMemo(() => {
    if (!selectedBot?.script_id) return 'Detached bot'
    return scriptNames[selectedBot.script_id] ?? 'Saved script'
  }, [selectedBot, scriptNames])

  const statusNormalized = (selectedBot?.status ?? 'unknown').toLowerCase()
  const canManagePosition = Boolean(selectedBot && Math.abs(selectedBot.stats?.position_qty ?? 0) > 0)
  const canStart = !['running', 'starting'].includes(statusNormalized)
  const canStop = ['running', 'starting'].includes(statusNormalized)

  useEffect(() => {
    if (!selectedBotId || statusNormalized !== 'starting') return undefined
    const timer = window.setInterval(() => {
      void loadDetails(selectedBotId)
    }, 1500)
    return () => window.clearInterval(timer)
  }, [loadDetails, selectedBotId, statusNormalized])

  const refreshDetails = useCallback(async () => {
    if (!selectedBotId) return
    await loadDetails(selectedBotId)
  }, [loadDetails, selectedBotId])

  const handleStart = useCallback(async () => {
    if (!selectedBotId) return
    setError(null)
    try {
      await api.startBot(selectedBotId)
      await loadDetails(selectedBotId)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to start bot')
    }
  }, [loadDetails, selectedBotId])

  const handleStop = useCallback(async () => {
    if (!selectedBotId) return
    setError(null)
    try {
      await api.stopBot(selectedBotId)
      await loadDetails(selectedBotId)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to stop bot')
    }
  }, [loadDetails, selectedBotId])

  const handleClosePosition = useCallback(async () => {
    if (!selectedBotId) return
    setIsClosingPosition(true)
    setError(null)
    try {
      await api.closeBotPosition(selectedBotId)
      await loadDetails(selectedBotId)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to close position')
    } finally {
      setIsClosingPosition(false)
    }
  }, [loadDetails, selectedBotId])

  const handleCancelOrder = useCallback(async (orderId: string) => {
    if (!selectedBotId) return
    setCancelingOrderId(orderId)
    setError(null)
    try {
      await api.cancelBotOrder(selectedBotId, orderId)
      await loadDetails(selectedBotId)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to cancel order')
    } finally {
      setCancelingOrderId(null)
    }
  }, [loadDetails, selectedBotId])

  const handleModifyLevel = useCallback(async (level: BotChartOrderLevel, price: number) => {
    if (!selectedBotId || !Number.isFinite(price) || price <= 0) return
    if (Math.abs(price - level.price) < 1e-12) return
    setModifyingLevelId(level.id)
    setError(null)
    useBotChartStore.getState().updateBotOrderLevel(level.orderId, level.valueKind, price)
    try {
      await api.modifyBotOrder(selectedBotId, level.orderId, {
        [level.valueKind]: price,
      })
      await loadDetails(selectedBotId)
    } catch (err) {
      await loadDetails(selectedBotId).catch(() => undefined)
      const message = err instanceof Error ? err.message : 'Failed to modify order level'
      if (!isStaleOrderError(message)) {
        setError(message)
      }
    } finally {
      setModifyingLevelId(null)
    }
  }, [loadDetails, selectedBotId])

  return {
    selectedBotId,
    selectedBot,
    selectedScriptName,
    botOrders,
    botFills,
    botLogs,
    isLoading,
    cancelingOrderId,
    modifyingLevelId,
    isClosingPosition,
    error,
    activeTab,
    setActiveTab,
    canManagePosition,
    canStart,
    canStop,
    refreshDetails,
    handleStart,
    handleStop,
    handleClosePosition,
    handleCancelOrder,
    handleModifyLevel,
  }
}
