import { useCallback, useEffect, useRef } from 'react'
import { api } from '../lib/api'
import { buildBacktestResult } from '../lib/backtestRunnerResponse'
import { detectPineVersion } from '../lib/pineVersion'
import { gatewaySocket } from '../lib/wsGatewaySocket'
import type { OhlcvBar } from '../store/appStore'
import { useAppEventsStore } from '../store/appEventsStore'
import { useBotChartStore } from '../store/botChartStore'
import { useBotWorkspaceStore } from '../store/botWorkspaceStore'
import { mergeBars } from '../store/botChartStore.bars'
import { shallow } from 'zustand/shallow'
import { normalizeTimeframe, timeframeToMs } from '../lib/timeframe'
import { loadSymbolMarketStats } from '../lib/marketMetadata'
import {
  buildBotMonitorCacheKey,
  buildBotMonitorCompileKey,
  evictBotMonitorCompile,
  readBotMonitorCompile,
  readBotMonitorSeed,
  writeBotMonitorCompile,
  writeBotMonitorSeed,
} from '../lib/botMonitorCache'
import type { CompileResponse, ScriptResponse, SymbolMarketStat } from '../lib/api'

const INITIAL_HISTORY_LIMIT = 4000
const MARKET_STAT_REFRESH_MS = 15000
const EXECUTION_DATA_REFRESH_MIN_MS = 2000
const EXECUTION_DATA_HISTORY_LIMIT = 100_000
const VISIBLE_SYNC_INTERVAL_MS = 30_000
const VISIBLE_SYNC_MIN_HIDDEN_MS = 2_000
const VISIBLE_SYNC_HISTORY_LIMIT = INITIAL_HISTORY_LIMIT
const INLINE_REALTIME_ENV = 'PINE_ALLOW_INLINE_REALTIME'
const INLINE_REALTIME_DISABLED_NEEDLE = 'Realtime Pine execution is disabled'

const normalizeMarketSymbol = (symbol?: string | null) => (symbol ?? '').trim().toUpperCase()

const stripMarketVenue = (symbol: string) => symbol.split(':').pop() ?? symbol

const sortBarsByTime = (bars: OhlcvBar[]) => bars.slice().sort((a, b) => a.time - b.time)

const buildExecutionHistoryOptions = (liveBoundaryTime: number | null | undefined) => ({
  limit: EXECUTION_DATA_HISTORY_LIMIT,
  since: liveBoundaryTime ?? undefined,
})

const errorMessage = (err: unknown, fallback = 'Request failed') =>
  err instanceof Error ? err.message : fallback

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

const isBotWorkerMonitorStatus = (status?: string | null) =>
  (status ?? '').trim().toLowerCase() === 'running'

const readFiniteNumber = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null

const readBotWorkerBar = (
  stats: Record<string, unknown> | null | undefined,
  key: 'last_bar' | 'last_confirmed_bar',
): OhlcvBar | null => {
  const raw = stats?.[key]
  if (!isRecord(raw)) return null
  const time = readFiniteNumber(raw.time)
  const open = readFiniteNumber(raw.open)
  const high = readFiniteNumber(raw.high)
  const low = readFiniteNumber(raw.low)
  const close = readFiniteNumber(raw.close)
  const volume = readFiniteNumber(raw.volume)
  if (time === null || open === null || high === null || low === null || close === null) {
    return null
  }
  return { time, open, high, low, close, volume: volume ?? 0 }
}

const isInlineRealtimeDisabledError = (err: unknown) => {
  const message = errorMessage(err, '')
  return (
    message.includes(INLINE_REALTIME_DISABLED_NEEDLE) ||
    message.includes(INLINE_REALTIME_ENV)
  )
}

const isStaleCompileRuntimeError = (err: unknown) => {
  const message = errorMessage(err, '').toLowerCase()
  return (
    message.includes('ir') &&
    (message.includes('not found') ||
      message.includes('unknown') ||
      message.includes('missing') ||
      message.includes('expired'))
  )
}

const realtimeFallbackMessage = (err: unknown) =>
  isInlineRealtimeDisabledError(err)
    ? `Realtime Pine is disabled by local safety guard (${INLINE_REALTIME_ENV}). Showing historical backtest and paper execution state.`
    : `Realtime monitor unavailable: ${errorMessage(err, 'failed to start realtime monitor')}`

const findSymbolMarketStat = (stats: SymbolMarketStat[], symbol?: string | null) => {
  const target = normalizeMarketSymbol(symbol)
  if (!target) return null
  const targetBase = stripMarketVenue(target)
  return (
    stats.find((stat) => {
      const current = normalizeMarketSymbol(stat.symbol)
      const currentBase = stripMarketVenue(current)
      return current === target || current === targetBase || currentBase === targetBase
    }) ?? null
  )
}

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
  const executionRefreshTimerRef = useRef<number | null>(null)
  const executionRefreshPendingBotRef = useRef<string | null>(null)
  const lastExecutionRefreshAtRef = useRef(0)
  const visibleSyncInFlightRef = useRef<string | null>(null)
  const hiddenAtRef = useRef<number | null>(null)
  useEffect(() => {
    sessionRef.current = realtimeSessionId
  }, [realtimeSessionId])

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
    [setBotFills, setBotOrders],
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
    [refreshExecutionData],
  )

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

  const refreshMarketStat = useCallback(
    async (symbol: string | null) => {
      if (!symbol) {
        setMarketStat(null)
        return
      }
      const stats = await loadSymbolMarketStats({ forceRefresh: true })
      if (stoppedRef.current) return
      const currentSymbol = useBotChartStore.getState().symbol
      if (normalizeMarketSymbol(currentSymbol) !== normalizeMarketSymbol(symbol)) return
      setMarketStat(findSymbolMarketStat(stats, symbol))
    },
    [setMarketStat],
  )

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
          const historyRes = await api.realtimeHistory({
            session_id: afterState.realtimeSessionId,
            history: mergedBars,
          })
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
    ],
  )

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

  useEffect(() => {
    if (!realtimeSessionId) {
      return
    }

    gatewaySocket.subscribeRealtime(realtimeSessionId, {
      onDelta: applyRealtimeDelta,
      onSnapshot: applyRealtimeSnapshot,
      onBar: handleBarUpdate,
      onError: () => undefined,
    })

    return () => {
      gatewaySocket.unsubscribeRealtime(realtimeSessionId)
    }
  }, [realtimeSessionId, applyRealtimeDelta, applyRealtimeSnapshot, handleBarUpdate])

  useEffect(() => {
    if (!realtimeSessionId) return
    const timer = window.setInterval(() => {
      gatewaySocket.ping()
    }, 20000)
    return () => window.clearInterval(timer)
  }, [realtimeSessionId])

  useEffect(() => {
    stoppedRef.current = false
    const loadRunId = loadRunRef.current + 1
    loadRunRef.current = loadRunId
    const isCurrentLoad = () => !stoppedRef.current && loadRunRef.current === loadRunId
    const refreshExecutionDataForLoad = async (botId: string) => {
      const options = buildExecutionHistoryOptions(useBotChartStore.getState().liveBoundaryTime)
      const [orders, fills] = await Promise.all([
        api.listBotOrders(botId, options),
        api.listBotFills(botId, options),
      ])
      if (!isCurrentLoad()) return
      setBotOrders(orders)
      setBotFills(fills)
    }
    const refreshMarketStatForLoad = async (symbol: string | null) => {
      if (!symbol) {
        if (isCurrentLoad()) setMarketStat(null)
        return
      }
      const stats = await loadSymbolMarketStats({ forceRefresh: true })
      if (!isCurrentLoad()) return
      const currentSymbol = useBotChartStore.getState().symbol
      if (normalizeMarketSymbol(currentSymbol) !== normalizeMarketSymbol(symbol)) return
      setMarketStat(findSymbolMarketStat(stats, symbol))
    }
    const loadLiveBarsForLoad = async (
      symbol: string,
      timeframe: string,
      liveBoundaryTime: number | null,
      historicalBars: OhlcvBar[],
    ) => {
      if (!liveBoundaryTime) {
        setBars(historicalBars)
        return historicalBars
      }
      const liveRes = await api.getData(
        symbol,
        timeframe,
        liveBoundaryTime,
        undefined,
        INITIAL_HISTORY_LIMIT,
      )
      if (!isCurrentLoad()) return historicalBars
      const liveBars = sortBarsByTime(liveRes.bars || [])
      const chartBars = mergeBars(historicalBars, liveBars)
      setBars(chartBars)
      return chartBars
    }
    const stopRealtimeSessionInBackground = (sessionId: string | null) => {
      if (!sessionId) return
      void api.realtimeStop(sessionId).catch(() => undefined)
    }
    const detachCurrentRealtimeSession = () => {
      const sessionId = sessionRef.current
      if (!sessionId) return
      sessionRef.current = null
      setRealtimeSessionId(null)
      stopRealtimeSessionInBackground(sessionId)
    }
    const compileStrategyForLoad = async (
      strategy: ScriptResponse,
      options?: { force?: boolean },
    ): Promise<{ compileRes: CompileResponse; cacheKey: string; fromCache: boolean } | null> => {
      const pineVersion = detectPineVersion(strategy.code)
      const cacheKey = buildBotMonitorCompileKey({
        scriptId: strategy.id,
        scriptVersion: strategy.version,
        scriptUpdatedAt: strategy.updated_at,
        pineVersion,
      })
      const cachedCompile = options?.force ? null : readBotMonitorCompile(cacheKey)
      if (cachedCompile) {
        setScriptMetadata(cachedCompile.script_metadata ?? null)
        return { compileRes: cachedCompile, cacheKey, fromCache: true }
      }

      setLoadState('backtest', 'Compiling strategy')
      const compileRes = await api.compile(strategy.code, pineVersion)
      if (!isCurrentLoad()) return null
      writeBotMonitorCompile(cacheKey, compileRes)
      setScriptMetadata(compileRes.script_metadata ?? null)
      return { compileRes, cacheKey, fromCache: false }
    }
    const startRealtimeForLoad = async (
      compileRes: CompileResponse,
      botSymbol: string,
      botTimeframe: string,
      historyBars: OhlcvBar[],
      inputs?: Record<string, unknown>,
    ): Promise<{ completed: boolean; warning: string | null; staleCompile: boolean }> => {
      if (historyBars.length === 0) {
        return { completed: true, warning: null, staleCompile: false }
      }
      setLoadState('realtime', 'Starting realtime monitor')
      try {
        const realtimeRes = await api.realtimeStart({
          ir_id: compileRes.ir_id,
          symbol: botSymbol,
          timeframe: botTimeframe,
          history: historyBars,
          inputs,
        })
        if (!isCurrentLoad()) {
          stopRealtimeSessionInBackground(realtimeRes.session_id)
          return { completed: false, warning: null, staleCompile: false }
        }
        sessionRef.current = realtimeRes.session_id
        setRealtimeSessionId(realtimeRes.session_id)
        applyRealtimeSnapshot(realtimeRes.snapshot)
        return { completed: true, warning: null, staleCompile: false }
      } catch (err) {
        if (!isCurrentLoad()) return { completed: false, warning: null, staleCompile: false }
        setRealtimeSessionId(null)
        return {
          completed: true,
          warning: realtimeFallbackMessage(err),
          staleCompile: isStaleCompileRuntimeError(err),
        }
      }
    }

    const loadBot = async () => {
      if (!selectedBotId) {
        detachCurrentRealtimeSession()
        if (isCurrentLoad()) {
          reset()
        }
        return
      }
      try {
        detachCurrentRealtimeSession()
        reset()
        setLoadState('loading', 'Preparing bot monitor')

        const bots = await api.listBots()
        if (!isCurrentLoad()) return
        const bot = bots.find((item) => item.id === selectedBotId)
        if (!bot) {
          if (isCurrentLoad()) {
            reset()
          }
          return
        }
        setSelectedBot(bot)
        const liveBoundaryTime =
          bot.first_run_started_at ?? bot.latest_run_started_at ?? bot.created_at ?? null
        setLiveBoundaryTime(liveBoundaryTime)

        const botSymbol = bot.symbol
        const botTimeframe = normalizeTimeframe(bot.timeframe)
        setSymbol(botSymbol)
        setTimeframe(botTimeframe)
        const inputs =
          bot.config && typeof bot.config === 'object'
            ? (bot.config.inputs as Record<string, unknown> | undefined)
            : undefined
        const strategy = bot.script_id ? await api.getScript(bot.script_id) : null
        if (!isCurrentLoad()) return

        if (strategy) {
          const monitorCacheKey = buildBotMonitorCacheKey({
            scriptId: strategy.id,
            scriptVersion: strategy.version,
            scriptUpdatedAt: strategy.updated_at,
            symbol: botSymbol,
            timeframe: botTimeframe,
            inputs,
            historyLimit: INITIAL_HISTORY_LIMIT,
            liveBoundaryTime,
          })
          const cachedSeed = readBotMonitorSeed(monitorCacheKey)
          if (cachedSeed) {
            setLoadState('history', `Restoring cached backtest ${botSymbol} ${botTimeframe}`)
            setBars(cachedSeed.bars)
            setBarsMeta(botSymbol, botTimeframe)
            setMarketSyminfo(cachedSeed.syminfo ?? null)
            setResult(cachedSeed.result)
            setScriptMetadata(cachedSeed.scriptMetadata)
            void loadLiveBarsForLoad(
              botSymbol,
              botTimeframe,
              liveBoundaryTime,
              cachedSeed.bars,
            ).catch(() => undefined)
            void refreshMarketStatForLoad(botSymbol).catch(() => {
              if (isCurrentLoad()) setMarketStat(null)
            })
            await refreshExecutionDataForLoad(selectedBotId).catch(() => undefined)
            if (isBotWorkerMonitorStatus(bot.status)) {
              applyBotWorkerStatsUpdate(bot.stats as Record<string, unknown> | null | undefined)
              setLoadState('running', 'Bot worker monitor is live')
              return
            }
            const compileInfo = await compileStrategyForLoad(strategy)
            if (!compileInfo) return
            let realtimeResult = await startRealtimeForLoad(
              compileInfo.compileRes,
              botSymbol,
              botTimeframe,
              cachedSeed.bars,
              inputs,
            )
            if (!realtimeResult.completed) return
            if (realtimeResult.staleCompile && compileInfo.fromCache) {
              evictBotMonitorCompile(compileInfo.cacheKey)
              const freshCompileInfo = await compileStrategyForLoad(strategy, { force: true })
              if (!freshCompileInfo) return
              realtimeResult = await startRealtimeForLoad(
                freshCompileInfo.compileRes,
                botSymbol,
                botTimeframe,
                cachedSeed.bars,
                inputs,
              )
              if (!realtimeResult.completed) return
            }
            setLoadState(
              'running',
              realtimeResult.warning ? 'Historical monitor ready' : 'Bot monitor is live',
              realtimeResult.warning,
            )
            return
          }
        }

        setLoadState('history', `Loading ${botSymbol} ${botTimeframe}`)
        const dataRes = await api.getData(
          botSymbol,
          botTimeframe,
          undefined,
          undefined,
          INITIAL_HISTORY_LIMIT
        )
        if (!isCurrentLoad()) return
        const historyBars = sortBarsByTime(dataRes.bars || [])
        setBars(historyBars)
        setBarsMeta(botSymbol, botTimeframe)
        setMarketSyminfo(dataRes.syminfo ?? null)
        void loadLiveBarsForLoad(botSymbol, botTimeframe, liveBoundaryTime, historyBars).catch(
          () => undefined,
        )
        void refreshMarketStatForLoad(botSymbol).catch(() => {
          if (isCurrentLoad()) setMarketStat(null)
        })
        await refreshExecutionDataForLoad(selectedBotId).catch(() => undefined)

        if (!strategy) {
          if (isBotWorkerMonitorStatus(bot.status)) {
            applyBotWorkerStatsUpdate(bot.stats as Record<string, unknown> | null | undefined)
            setLoadState('running', 'Bot worker monitor is live')
            return
          }
          setLoadState('running', 'Chart history loaded')
          return
        }
        let compileInfo = await compileStrategyForLoad(strategy)
        if (!compileInfo) return

        if (historyBars.length > 0) {
          setLoadState('backtest', 'Running historical backtest')
          const runHistoricalBacktest = (irId: string) =>
            api.backtest(
              irId,
              botSymbol,
              botTimeframe,
              undefined,
              inputs,
              'cpu',
              undefined,
              historyBars,
              { include_logs: false },
          )
          let backtestRes: Awaited<ReturnType<typeof api.backtest>>
          try {
            backtestRes = await runHistoricalBacktest(compileInfo.compileRes.ir_id)
          } catch (err) {
            if (!compileInfo.fromCache || !isStaleCompileRuntimeError(err)) {
              throw err
            }
            evictBotMonitorCompile(compileInfo.cacheKey)
            const freshCompileInfo = await compileStrategyForLoad(strategy, { force: true })
            if (!freshCompileInfo) return
            compileInfo = freshCompileInfo
            backtestRes = await runHistoricalBacktest(compileInfo.compileRes.ir_id)
          }
          if (!isCurrentLoad()) return
          const historicalResult = buildBacktestResult({
            response: backtestRes,
            previousResult: null,
            sourceBarIndexOffset: 0,
            barsContextLength: historyBars.length,
          })
          setResult(historicalResult)
          writeBotMonitorSeed(
            buildBotMonitorCacheKey({
              scriptId: strategy.id,
              scriptVersion: strategy.version,
              scriptUpdatedAt: strategy.updated_at,
              symbol: botSymbol,
              timeframe: botTimeframe,
              inputs,
              historyLimit: INITIAL_HISTORY_LIMIT,
              liveBoundaryTime,
            }),
            {
              bars: historyBars,
              syminfo: dataRes.syminfo ?? null,
              result: historicalResult,
              scriptMetadata: compileInfo.compileRes.script_metadata ?? null,
            },
          )
        }

        if (isBotWorkerMonitorStatus(bot.status)) {
          applyBotWorkerStatsUpdate(bot.stats as Record<string, unknown> | null | undefined)
          setLoadState('running', 'Bot worker monitor is live')
          return
        }

        let realtimeResult = await startRealtimeForLoad(
          compileInfo.compileRes,
          botSymbol,
          botTimeframe,
          historyBars,
          inputs,
        )
        if (!realtimeResult.completed) return
        if (realtimeResult.staleCompile && compileInfo.fromCache) {
          evictBotMonitorCompile(compileInfo.cacheKey)
          const freshCompileInfo = await compileStrategyForLoad(strategy, { force: true })
          if (!freshCompileInfo) return
          realtimeResult = await startRealtimeForLoad(
            freshCompileInfo.compileRes,
            botSymbol,
            botTimeframe,
            historyBars,
            inputs,
          )
          if (!realtimeResult.completed) return
        }
        setLoadState(
          'running',
          realtimeResult.warning ? 'Historical monitor ready' : 'Bot monitor is live',
          realtimeResult.warning,
        )
      } catch (err) {
        if (!isCurrentLoad()) return
        setLoadState(
          'error',
          'Bot monitor failed',
          errorMessage(err, 'Failed to load bot monitor'),
        )
      }
    }

    loadBot()

    return () => {
      if (loadRunRef.current === loadRunId) {
        stoppedRef.current = true
      }
      detachCurrentRealtimeSession()
    }
  }, [
    selectedBotId,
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
  ])

  useEffect(() => {
    if (!selectedBotId || !activeSymbol) return
    const timer = window.setInterval(() => {
      void refreshMarketStat(activeSymbol).catch(() => {
        if (!stoppedRef.current) setMarketStat(null)
      })
    }, MARKET_STAT_REFRESH_MS)
    return () => window.clearInterval(timer)
  }, [activeSymbol, refreshMarketStat, selectedBotId, setMarketStat])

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
