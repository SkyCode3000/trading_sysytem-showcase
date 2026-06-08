import { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react'
import { shallow } from 'zustand/shallow'
import { api } from '../lib/api'
import { mergePrependedHistory } from '../lib/historyPaging'
import { buildRealtimeHistoryRequest } from '../lib/realtimeRequests'
import { timeframeToMs } from '../lib/timeframe'
import { useBotChartStore } from '../store/botChartStore'
import { useBotWorkspaceStore } from '../store/botWorkspaceStore'
import { useI18n } from '../i18n'
import type { HistoryLoadResult, HistoryRequest } from './chartCanvas/types'
import {
  alignBotBoundaryTime,
  buildBotOrderLevels,
  buildBotTradeMarkers,
  filterBacktestTradesBeforeBoundary,
  type BotOrderLevelEditState,
} from './botChart/botChartOverlayModel'
import { BotChartMicrostructureStrip } from './botChart/BotChartMicrostructureStrip'
import { snapOrderLevelPrice } from './botChart/orderLevelPrice'
import { cn } from '../lib/cn'

const ChartCanvas = lazy(() => import('./ChartCanvas'))
const EXECUTION_DATA_HISTORY_LIMIT = 100_000

const isStaleOrderError = (message: string) => {
  const normalized = message.toLowerCase()
  return (
    normalized.includes('order not found') ||
    normalized.includes('no longer active') ||
    normalized.includes('not modifiable') ||
    normalized.includes('no remaining quantity')
  )
}

export default function BotChartPanel() {
  const { t } = useI18n()
  const {
    loadStage,
    loadMessage,
    loadError,
    selectedBot,
    liveBoundaryTime,
    bars,
    result,
    scriptMetadata,
    symbol,
    timeframe,
    setBars,
    marketSyminfo,
    marketStat,
    realtimeSessionId,
    botOrders,
    botFills,
    setBotOrders,
    setBotFills,
    updateBotOrderLevel,
    applyRealtimeSnapshot,
  } = useBotChartStore(
    (state) => ({
      loadStage: state.loadStage,
      loadMessage: state.loadMessage,
      loadError: state.loadError,
      selectedBot: state.selectedBot,
      liveBoundaryTime: state.liveBoundaryTime,
      bars: state.bars,
      result: state.result,
      scriptMetadata: state.scriptMetadata,
      symbol: state.symbol,
      timeframe: state.timeframe,
      setBars: state.setBars,
      marketSyminfo: state.marketSyminfo,
      marketStat: state.marketStat,
      realtimeSessionId: state.realtimeSessionId,
      botOrders: state.botOrders,
      botFills: state.botFills,
      setBotOrders: state.setBotOrders,
      setBotFills: state.setBotFills,
      updateBotOrderLevel: state.updateBotOrderLevel,
      applyRealtimeSnapshot: state.applyRealtimeSnapshot,
    }),
    shallow
  )
  const { selectedBotId } = useBotWorkspaceStore(
    (state) => ({ selectedBotId: state.selectedBotId }),
    shallow
  )
  const [levelEditStates, setLevelEditStates] = useState<Record<string, BotOrderLevelEditState>>({})
  const [levelNotice, setLevelNotice] = useState<{
    status: BotOrderLevelEditState
    message: string
  } | null>(null)
  const stageLabel = useMemo<Record<string, string>>(
    () => ({
      idle: t('botChart.stage.idle'),
      loading: t('botChart.stage.loading'),
      history: t('botChart.stage.history'),
      backtest: t('botChart.stage.backtest'),
      realtime: t('botChart.stage.realtime'),
      running: t('botChart.stage.running'),
      error: t('botChart.stage.error'),
    }),
    [t],
  )

  const botSessionDividerTime = useMemo(
    () => alignBotBoundaryTime(bars, liveBoundaryTime),
    [bars, liveBoundaryTime],
  )
  const chartResult = useMemo(() => {
    if (!result || !botSessionDividerTime) return result
    const trades = filterBacktestTradesBeforeBoundary(result.trades, botSessionDividerTime)
    return trades.length === result.trades.length ? result : { ...result, trades }
  }, [botSessionDividerTime, result])
  const botTradeMarkers = useMemo(
    () => buildBotTradeMarkers(botFills, botOrders),
    [botFills, botOrders],
  )
  const botOrderLevels = useMemo(
    () => buildBotOrderLevels(botOrders, selectedBot?.stats?.position_qty, levelEditStates),
    [botOrders, levelEditStates, selectedBot?.stats?.position_qty],
  )
  const normalizeOrderLevelPrice = useCallback(
    (price: number) => snapOrderLevelPrice(price, marketSyminfo?.mintick ?? null),
    [marketSyminfo?.mintick],
  )

  useEffect(() => {
    if (!levelNotice || levelNotice.status === 'pending') return
    const timer = window.setTimeout(() => {
      setLevelNotice((current) =>
        current?.status === levelNotice.status && current.message === levelNotice.message
          ? null
          : current,
      )
      setLevelEditStates((current) => {
        const pendingEntries = Object.entries(current).filter(([, status]) => status === 'pending')
        return pendingEntries.length === Object.keys(current).length
          ? current
          : Object.fromEntries(pendingEntries)
      })
    }, 2500)
    return () => window.clearTimeout(timer)
  }, [levelNotice])

  const setLevelEditState = useCallback(
    (levelId: string, status: BotOrderLevelEditState) => {
      setLevelEditStates((current) =>
        current[levelId] === status ? current : { ...current, [levelId]: status },
      )
    },
    [],
  )

  const clearLevelEditState = useCallback((levelId: string) => {
    setLevelEditStates((current) => {
      if (!(levelId in current)) return current
      const next = { ...current }
      delete next[levelId]
      return next
    })
  }, [])

  const setStableLevelNotice = useCallback(
    (status: BotOrderLevelEditState, message: string) => {
      setLevelNotice((current) =>
        current?.status === status && current.message === message ? current : { status, message },
      )
    },
    [],
  )

  const refreshExecutionData = useCallback(async () => {
    if (!selectedBotId) return
    const options = {
      limit: EXECUTION_DATA_HISTORY_LIMIT,
      since: liveBoundaryTime ?? undefined,
    }
    const [orders, fills] = await Promise.all([
      api.listBotOrders(selectedBotId, options),
      api.listBotFills(selectedBotId, options),
    ])
    setBotOrders(orders)
    setBotFills(fills)
  }, [liveBoundaryTime, selectedBotId, setBotFills, setBotOrders])

  const handleLevelCommit = useCallback(
    async (levelId: string, price: number) => {
      const level = botOrderLevels.find((item) => item.id === levelId)
      if (!level || !selectedBotId) {
        setLevelEditStates((current) => {
          if (!(levelId in current)) return current
          const next = { ...current }
          delete next[levelId]
          return next
        })
        return
      }
      const snappedPrice = normalizeOrderLevelPrice(price)
      const currentPrice = normalizeOrderLevelPrice(level.price)
      if (Math.abs(snappedPrice - currentPrice) < 1e-12) {
        clearLevelEditState(levelId)
        return
      }
      setLevelEditState(levelId, 'pending')
      setStableLevelNotice('pending', t('botChart.level.modifyPending', { label: level.label }))
      updateBotOrderLevel(level.orderId, level.valueKind, snappedPrice)
      try {
        await api.modifyBotOrder(selectedBotId, level.orderId, {
          [level.valueKind]: snappedPrice,
        })
        setLevelEditState(levelId, 'accepted')
        setStableLevelNotice('accepted', t('botChart.level.modifyAccepted', { label: level.label }))
        await refreshExecutionData()
      } catch (err) {
        const message = err instanceof Error ? err.message : t('botChart.level.modifyFailed')
        await refreshExecutionData().catch(() => undefined)
        if (isStaleOrderError(message)) {
          clearLevelEditState(levelId)
          setStableLevelNotice('accepted', t('botChart.level.staleOrderRefreshed'))
        } else {
          setLevelEditState(levelId, 'rejected')
          setStableLevelNotice('rejected', message)
        }
      }
    },
    [
      botOrderLevels,
      clearLevelEditState,
      normalizeOrderLevelPrice,
      refreshExecutionData,
      selectedBotId,
      setLevelEditState,
      setStableLevelNotice,
      t,
      updateBotOrderLevel,
    ],
  )

  const levelNoticeClass =
    levelNotice?.status === 'accepted'
      ? 'border-[#34D399]/40 text-[#34D399]'
      : levelNotice?.status === 'rejected'
        ? 'border-[hsl(var(--tv-red)/0.35)] text-[hsl(var(--tv-red))]'
        : 'border-[#F59E0B]/40 text-[#F59E0B]'
  const isRuntimeWarning = loadStage === 'running' && Boolean(loadError)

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
          const historyRes = await api.realtimeHistory(
            buildRealtimeHistoryRequest(realtimeSessionId, mergeResult.merged),
          )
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
      <div className="surface-grid flex h-full w-full items-center justify-center bg-[hsl(var(--background)/0.42)] px-6 text-center">
        <div className="max-w-md">
          <div className="text-xl font-semibold text-foreground">{t('botChart.empty.title')}</div>
          <div className="mt-2 text-sm leading-6 text-muted-foreground">
            {t('botChart.empty.copy')}
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="relative h-full w-full overflow-hidden">
      <div className="pointer-events-none absolute left-4 top-4 z-10 flex max-w-[min(720px,calc(100%-2rem))] flex-wrap items-center gap-2">
        <div
          className={cn(
            'rounded-lg border bg-background/82 px-3 py-2 text-xs shadow-lg backdrop-blur',
            loadStage === 'error'
              ? 'border-[hsl(var(--tv-red)/0.35)] text-[hsl(var(--tv-red))]'
              : isRuntimeWarning
                ? 'border-[#F59E0B]/40 text-[#F59E0B]'
              : 'border-border/70 text-foreground',
          )}
        >
          <span className="font-semibold">{stageLabel[loadStage] ?? loadStage}</span>
          {loadMessage ? <span className="ml-2 text-muted-foreground">{loadMessage}</span> : null}
          {loadError ? <span className="ml-2">{loadError}</span> : null}
        </div>
        <div className="rounded-lg border border-border/70 bg-background/82 px-3 py-2 text-xs text-muted-foreground shadow-lg backdrop-blur">
          <span className="mr-3 inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[hsl(var(--tv-green))]" />
            {t('botChart.legend.backtest')}
          </span>
          <span className="mr-3 inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[#38BDF8]" />
            {t('botChart.legend.botBuy')}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[#F59E0B]" />
            {t('botChart.legend.botSell')}
          </span>
        </div>
        <BotChartMicrostructureStrip
          marketStat={marketStat}
          lastPrice={selectedBot?.stats?.last_price ?? null}
        />
        {levelNotice ? (
          <div className={cn('rounded-lg border bg-background/88 px-3 py-2 text-xs shadow-lg backdrop-blur', levelNoticeClass)}>
            {levelNotice.message}
          </div>
        ) : null}
      </div>
      <Suspense
        fallback={
          <div className="flex h-full w-full items-center justify-center text-sm text-muted-foreground">
            {t('botChart.loadingEngine')}
          </div>
        }
      >
        <ChartCanvas
          key={contextKey}
          bars={bars}
          result={chartResult}
          marketSyminfo={marketSyminfo}
          scriptMetadata={scriptMetadata}
          contextKey={contextKey}
          timeframe={timeframe ?? undefined}
          botSessionDividerTime={botSessionDividerTime}
          botTradeMarkers={botTradeMarkers}
          botOrderLevels={botOrderLevels}
          onBotOrderLevelCommit={handleLevelCommit}
          onRequestMoreHistory={handleRequestMoreHistory}
        />
      </Suspense>
    </div>
  )
}
