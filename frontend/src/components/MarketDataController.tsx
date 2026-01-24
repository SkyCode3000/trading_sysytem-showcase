import { useCallback, useEffect, useRef } from 'react'
import { api } from '../lib/api'
import { gatewaySocket } from '../lib/wsGatewaySocket'
import { useAppStore } from '../store/appStore'
import { shallow } from 'zustand/shallow'
import type { OhlcvBar } from '../store/appStore'

const INITIAL_HISTORY_LIMIT = 5000

export default function MarketDataController() {
  const {
    symbol,
    timeframe,
    setBars,
    setBarsMeta,
    setResult,
    setError,
    updateLastBar,
    setMarketSyminfo,
    realtimeSessionId,
    isLoading,
    bars,
    barsSymbol,
    barsTimeframe,
    applyRealtimeDelta,
    applyRealtimeSnapshot,
  } = useAppStore(
    (state) => ({
      symbol: state.symbol,
      timeframe: state.timeframe,
      setBars: state.setBars,
      setBarsMeta: state.setBarsMeta,
      setResult: state.setResult,
      setError: state.setError,
      updateLastBar: state.updateLastBar,
      setMarketSyminfo: state.setMarketSyminfo,
      realtimeSessionId: state.realtimeSessionId,
      isLoading: state.isLoading,
      bars: state.bars,
      barsSymbol: state.barsSymbol,
      barsTimeframe: state.barsTimeframe,
      applyRealtimeDelta: state.applyRealtimeDelta,
      applyRealtimeSnapshot: state.applyRealtimeSnapshot,
    }),
    shallow
  )

  const sessionRef = useRef(realtimeSessionId)
  const stoppedRef = useRef(false)
  const loadInFlightRef = useRef<string | null>(null)
  useEffect(() => {
    sessionRef.current = realtimeSessionId
  }, [realtimeSessionId])

  const handleBarUpdate = useCallback(
    (update: { bar: OhlcvBar; is_new_bar: boolean; confirmed_bar?: OhlcvBar | null }) => {
      // console.log('[MarketDataController] handleBarUpdate', update.bar.time, update.bar.close, update.is_new_bar)
      if (update.confirmed_bar) {
        updateLastBar(update.confirmed_bar)
      }
      updateLastBar(update.bar)
    },
    [updateLastBar]
  )

  useEffect(() => {
    if (!realtimeSessionId) {
      return
    }

    gatewaySocket.subscribeRealtime(realtimeSessionId, {
      onDelta: applyRealtimeDelta,
      onSnapshot: applyRealtimeSnapshot,
      onBar: handleBarUpdate,
      onError: (message) => setError(message),
    })

    return () => {
      gatewaySocket.unsubscribeRealtime(realtimeSessionId)
    }
  }, [realtimeSessionId, applyRealtimeDelta, applyRealtimeSnapshot, handleBarUpdate, setError])

  useEffect(() => {
    if (!realtimeSessionId) return
    const timer = window.setInterval(() => {
      gatewaySocket.ping()
    }, 20000)
    return () => window.clearInterval(timer)
  }, [realtimeSessionId])

  useEffect(() => {
    stoppedRef.current = false
    const requestKey = `${symbol}|${timeframe}`
    const loadInitial = async () => {
      if (loadInFlightRef.current === requestKey) {
        return
      }
      // Check store directly for realtime session (not stale closure value)
      const latestState = useAppStore.getState()
      const currentSessionId = latestState.realtimeSessionId
      // Skip loading fresh data if a realtime session is already running
      // (backtest has already set the correct bars for the realtime session)
      if (currentSessionId) {
        return
      }
      if (latestState.isLoading) {
        return
      }
      if (
        latestState.bars.length > 0 &&
        latestState.barsSymbol === symbol &&
        latestState.barsTimeframe === timeframe
      ) {
        return
      }
      loadInFlightRef.current = requestKey
      try {
        setBars([])
        setBarsMeta(symbol, timeframe)
        setResult(null)
        const dataRes = await api.getData(symbol, timeframe, undefined, undefined, INITIAL_HISTORY_LIMIT)
        if (stoppedRef.current) return
        // Check again after async call - session might have started
        if (useAppStore.getState().realtimeSessionId) {
          return
        }
        const sortedBars = (dataRes.bars || []).slice().sort((a, b) => a.time - b.time)
        setBars(sortedBars)
        setBarsMeta(symbol, timeframe)
        setMarketSyminfo(dataRes.syminfo ?? null)
      } catch (err) {
        if (!stoppedRef.current) {
          setError(err instanceof Error ? err.message : 'Failed to load market data')
        }
      } finally {
        if (loadInFlightRef.current === requestKey) {
          loadInFlightRef.current = null
        }
      }
    }

    loadInitial()

    return () => {
      stoppedRef.current = true
    }
  }, [
    symbol,
    timeframe,
    setBars,
    setBarsMeta,
    setResult,
    setError,
    setMarketSyminfo,
  ])

  return null
}
