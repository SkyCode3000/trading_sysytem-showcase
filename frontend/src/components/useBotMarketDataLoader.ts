import { useEffect, type MutableRefObject } from 'react'
import { api, type CompileResponse, type ScriptResponse } from '../lib/api'
import { buildBacktestResult } from '../lib/backtestRunnerResponse'
import {
  buildBotMonitorCacheKey,
  buildBotMonitorCompileKey,
  evictBotMonitorCompile,
  readBotMonitorCompile,
  readBotMonitorSeed,
  writeBotMonitorCompile,
  writeBotMonitorSeed,
} from '../lib/botMonitorCache'
import { loadSymbolMarketStats } from '../lib/marketMetadata'
import { detectPineVersion } from '../lib/pineVersion'
import { buildRealtimeStartRequest } from '../lib/realtimeRequests'
import { normalizeTimeframe } from '../lib/timeframe'
import type { OhlcvBar } from '../store/appStore'
import { useBotChartStore, type BotChartState } from '../store/botChartStore'
import { mergeBars } from '../store/botChartStore.bars'
import {
  INITIAL_HISTORY_LIMIT,
  buildExecutionHistoryOptions,
  errorMessage,
  findSymbolMarketStat,
  isBotWorkerMonitorStatus,
  isStaleCompileRuntimeError,
  normalizeMarketSymbol,
  realtimeFallbackMessage,
  sortBarsByTime,
  type BotMonitorCompileInfo,
} from './botMarketDataControllerModel'

type BotMarketDataLoaderStore = Pick<
  BotChartState,
  | 'setBars'
  | 'setBarsMeta'
  | 'setBotFills'
  | 'setBotOrders'
  | 'setLiveBoundaryTime'
  | 'setLoadState'
  | 'setMarketStat'
  | 'setMarketSyminfo'
  | 'setRealtimeSessionId'
  | 'setResult'
  | 'setScriptMetadata'
  | 'setSelectedBot'
  | 'setSymbol'
  | 'setTimeframe'
  | 'applyRealtimeSnapshot'
  | 'reset'
>

type UseBotMarketDataLoaderOptions = BotMarketDataLoaderStore & {
  selectedBotId: string | null
  sessionRef: MutableRefObject<string | null>
  stoppedRef: MutableRefObject<boolean>
  loadRunRef: MutableRefObject<number>
  applyBotWorkerStatsUpdate: (stats: Record<string, unknown> | null | undefined) => void
}

export function useBotMarketDataLoader({
  selectedBotId,
  sessionRef,
  stoppedRef,
  loadRunRef,
  setBars,
  setBarsMeta,
  setBotFills,
  setBotOrders,
  setLiveBoundaryTime,
  setLoadState,
  setMarketStat,
  setMarketSyminfo,
  setRealtimeSessionId,
  setResult,
  setScriptMetadata,
  setSelectedBot,
  setSymbol,
  setTimeframe,
  applyRealtimeSnapshot,
  reset,
  applyBotWorkerStatsUpdate,
}: UseBotMarketDataLoaderOptions) {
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
      ): Promise<BotMonitorCompileInfo | null> => {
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
          const realtimeRes = await api.realtimeStart(buildRealtimeStartRequest({
            irId: compileRes.ir_id,
            symbol: botSymbol,
            timeframe: botTimeframe,
            history: historyBars,
            inputs,
          }))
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
      loadRunRef,
      reset,
      sessionRef,
      stoppedRef,
    ])
}
