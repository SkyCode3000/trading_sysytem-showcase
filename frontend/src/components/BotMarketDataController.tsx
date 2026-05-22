import { useCallback, useEffect, useRef } from 'react'
import { api, ApiClientError } from '../lib/api'
import { buildBacktestResult } from '../lib/backtestRunnerResponse'
import { detectPineVersion } from '../lib/pineVersion'
import { gatewaySocket } from '../lib/wsGatewaySocket'
import type { OhlcvBar } from '../store/appStore'
import { useAppEventsStore } from '../store/appEventsStore'
import { useBotChartStore } from '../store/botChartStore'
import { useBotWorkspaceStore } from '../store/botWorkspaceStore'
import { shallow } from 'zustand/shallow'
import { normalizeTimeframe } from '../lib/timeframe'
import { loadSymbolMarketStats } from '../lib/marketMetadata'
import type { SymbolMarketStat } from '../lib/api'

const INITIAL_HISTORY_LIMIT = 4000
const MARKET_STAT_REFRESH_MS = 15000
const INLINE_REALTIME_ENV = 'PINE_ALLOW_INLINE_REALTIME'
const INLINE_REALTIME_DISABLED_NEEDLE = 'Realtime Pine execution is disabled'

const normalizeMarketSymbol = (symbol?: string | null) => (symbol ?? '').trim().toUpperCase()

const stripMarketVenue = (symbol: string) => symbol.split(':').pop() ?? symbol

const errorMessage = (err: unknown, fallback = 'Request failed') =>
  err instanceof Error ? err.message : fallback

const isInlineRealtimeDisabledError = (err: unknown) => {
  const message = errorMessage(err, '')
  return (
    message.includes(INLINE_REALTIME_DISABLED_NEEDLE) ||
    message.includes(INLINE_REALTIME_ENV) ||
    (err instanceof ApiClientError && err.status === 503 && err.code === 'API_EXECUTION')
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
  useEffect(() => {
    sessionRef.current = realtimeSessionId
  }, [realtimeSessionId])

  const refreshExecutionData = useCallback(
    async (botId: string) => {
      const [orders, fills] = await Promise.all([
        api.listBotOrders(botId, 1000),
        api.listBotFills(botId, 1000),
      ])
      if (stoppedRef.current) return
      setBotOrders(orders)
      setBotFills(fills)
    },
    [setBotFills, setBotOrders],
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
      const [orders, fills] = await Promise.all([
        api.listBotOrders(botId, 1000),
        api.listBotFills(botId, 1000),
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

    const loadBot = async () => {
      if (!selectedBotId) {
        if (sessionRef.current) {
          await api.realtimeStop(sessionRef.current)
          if (isCurrentLoad()) {
            setRealtimeSessionId(null)
          }
        }
        if (isCurrentLoad()) {
          reset()
        }
        return
      }
      try {
        setLoadState('loading', 'Preparing bot monitor')
        setBars([])
        setBarsMeta(null, null)
        setResult(null)
        setScriptMetadata(null)
        setSelectedBot(null)
        setLiveBoundaryTime(null)
        setMarketStat(null)
        setBotOrders([])
        setBotFills([])

        if (sessionRef.current) {
          await api.realtimeStop(sessionRef.current)
          if (!isCurrentLoad()) return
          setRealtimeSessionId(null)
        }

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
        setLiveBoundaryTime(bot.latest_run_started_at ?? bot.created_at ?? null)

        const botSymbol = bot.symbol
        const botTimeframe = normalizeTimeframe(bot.timeframe)
        setSymbol(botSymbol)
        setTimeframe(botTimeframe)

        setLoadState('history', `Loading ${botSymbol} ${botTimeframe}`)
        const dataRes = await api.getData(
          botSymbol,
          botTimeframe,
          undefined,
          undefined,
          INITIAL_HISTORY_LIMIT
        )
        if (!isCurrentLoad()) return
        const historyBars = (dataRes.bars || []).slice().sort((a, b) => a.time - b.time)
        setBars(historyBars)
        setBarsMeta(botSymbol, botTimeframe)
        setMarketSyminfo(dataRes.syminfo ?? null)
        void refreshMarketStatForLoad(botSymbol).catch(() => {
          if (isCurrentLoad()) setMarketStat(null)
        })
        await refreshExecutionDataForLoad(selectedBotId).catch(() => undefined)

        if (!bot.script_id) {
          setLoadState('running', 'Chart history loaded')
          return
        }
        setLoadState('backtest', 'Compiling strategy')
        const strategy = await api.getScript(bot.script_id)
        if (!isCurrentLoad()) return
        const compileRes = await api.compile(strategy.code, detectPineVersion(strategy.code))
        if (!isCurrentLoad()) return
        setScriptMetadata(compileRes.script_metadata ?? null)

        const inputs =
          bot.config && typeof bot.config === 'object'
            ? (bot.config.inputs as Record<string, unknown> | undefined)
            : undefined

        if (historyBars.length > 0) {
          setLoadState('backtest', 'Running historical backtest')
          const backtestRes = await api.backtest(
            compileRes.ir_id,
            botSymbol,
            botTimeframe,
            undefined,
            inputs,
            'cpu',
            undefined,
            historyBars,
            { include_logs: false },
          )
          if (!isCurrentLoad()) return
          setResult(buildBacktestResult({
            response: backtestRes,
            previousResult: null,
            sourceBarIndexOffset: 0,
            barsContextLength: historyBars.length,
          }))
        }

        let realtimeWarning: string | null = null
        if (historyBars.length > 0) {
          setLoadState('realtime', 'Starting realtime monitor')
          try {
            const realtimeRes = await api.realtimeStart({
              ir_id: compileRes.ir_id,
              symbol: botSymbol,
              timeframe: botTimeframe,
              history: historyBars,
              inputs,
            })
            if (!isCurrentLoad()) return
            setRealtimeSessionId(realtimeRes.session_id)
            applyRealtimeSnapshot(realtimeRes.snapshot)
          } catch (err) {
            if (!isCurrentLoad()) return
            setRealtimeSessionId(null)
            realtimeWarning = realtimeFallbackMessage(err)
          }
        }
        setLoadState(
          'running',
          realtimeWarning ? 'Historical monitor ready' : 'Bot monitor is live',
          realtimeWarning,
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
    void refreshExecutionData(selectedBotId).catch(() => undefined)
  }, [lastBotUpdate, refreshExecutionData, selectedBotId, setSelectedBot])

  return null
}
