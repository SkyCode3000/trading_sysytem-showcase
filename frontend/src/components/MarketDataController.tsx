import { useCallback, useEffect, useRef } from 'react'
import { shallow } from 'zustand/shallow'
import { api } from '../lib/api'
import { timeframeToMs } from '../lib/timeframe'
import { gatewaySocket } from '../lib/wsGatewaySocket'
import type { OhlcvBar } from '../store/appStore'
import { useAppStore } from '../store/appStore'

const INITIAL_HISTORY_LIMIT = 1500
const INCREMENTAL_REFRESH_LIMIT = 4
const BACKGROUND_REFRESH_INTERVAL_MS = 15000

const hasBarChanged = (left: OhlcvBar, right: OhlcvBar) =>
  left.time !== right.time ||
  left.open !== right.open ||
  left.high !== right.high ||
  left.low !== right.low ||
  left.close !== right.close ||
  left.volume !== right.volume

const mergeBars = (existing: OhlcvBar[], incoming: OhlcvBar[]) => {
  if (incoming.length === 0) return existing

  const barsByTime = new Map<number, OhlcvBar>()
  existing.forEach((bar) => barsByTime.set(bar.time, bar))

  let changed = false
  incoming.forEach((bar) => {
    const previous = barsByTime.get(bar.time)
    if (!previous || hasBarChanged(previous, bar)) {
      changed = true
      barsByTime.set(bar.time, bar)
    }
  })

  if (!changed) {
    return existing
  }

  return Array.from(barsByTime.values()).sort((a, b) => a.time - b.time)
}

export default function MarketDataController() {
  const {
    symbol,
    timeframe,
    setBars,
    setBarsMeta,
    setGlobalError,
    applyBarUpdate,
    setMarketSyminfo,
    realtimeSessionId,
    applyRealtimeDelta,
    applyRealtimeSnapshot,
  } = useAppStore(
    (state) => ({
      symbol: state.symbol,
      timeframe: state.timeframe,
      setBars: state.setBars,
      setBarsMeta: state.setBarsMeta,
      setGlobalError: state.setGlobalError,
      applyBarUpdate: state.applyBarUpdate,
      setMarketSyminfo: state.setMarketSyminfo,
      realtimeSessionId: state.realtimeSessionId,
      applyRealtimeDelta: state.applyRealtimeDelta,
      applyRealtimeSnapshot: state.applyRealtimeSnapshot,
    }),
    shallow
  )

  const sessionRef = useRef(realtimeSessionId)
  const stoppedRef = useRef(false)
  const loadInFlightRef = useRef<string | null>(null)
  const refreshInFlightRef = useRef<string | null>(null)

  useEffect(() => {
    sessionRef.current = realtimeSessionId
  }, [realtimeSessionId])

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
      onError: (message) => setGlobalError(message),
    })

    return () => {
      gatewaySocket.unsubscribeRealtime(realtimeSessionId)
    }
  }, [realtimeSessionId, applyRealtimeDelta, applyRealtimeSnapshot, handleBarUpdate, setGlobalError])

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

      const latestState = useAppStore.getState()
      if (latestState.realtimeSessionId || latestState.isLoading) {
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
        setBarsMeta(symbol, timeframe)
        const dataRes = await api.getData(
          symbol,
          timeframe,
          undefined,
          undefined,
          INITIAL_HISTORY_LIMIT
        )
        if (stoppedRef.current) return
        if (useAppStore.getState().realtimeSessionId) {
          return
        }

        const sortedBars = (dataRes.bars || []).slice().sort((a, b) => a.time - b.time)
        setBars(sortedBars)
        setBarsMeta(symbol, timeframe)
        setMarketSyminfo(dataRes.syminfo ?? null)
      } catch (err) {
        if (!stoppedRef.current) {
          setGlobalError(err instanceof Error ? err.message : 'Failed to load market data')
        }
      } finally {
        if (loadInFlightRef.current === requestKey) {
          loadInFlightRef.current = null
        }
      }
    }

    void loadInitial()

    return () => {
      stoppedRef.current = true
    }
  }, [symbol, timeframe, setBars, setBarsMeta, setGlobalError, setMarketSyminfo])

  const refreshLatestBars = useCallback(async () => {
    const requestKey = `${symbol}|${timeframe}`
    if (
      refreshInFlightRef.current === requestKey ||
      loadInFlightRef.current === requestKey
    ) {
      return
    }

    const latestState = useAppStore.getState()
    const hasBarsForContext =
      latestState.bars.length > 0 &&
      latestState.barsSymbol === symbol &&
      latestState.barsTimeframe === timeframe

    if (
      !hasBarsForContext ||
      latestState.realtimeSessionId ||
      latestState.isLoading ||
      latestState.symbol !== symbol ||
      latestState.timeframe !== timeframe
    ) {
      return
    }

    const timeframeMs = timeframeToMs(timeframe)
    const lastBarTime = latestState.bars[latestState.bars.length - 1]?.time
    const startTime =
      lastBarTime && timeframeMs ? Math.max(0, lastBarTime - timeframeMs) : undefined

    refreshInFlightRef.current = requestKey
    try {
      const dataRes = await api.getData(
        symbol,
        timeframe,
        startTime,
        undefined,
        INCREMENTAL_REFRESH_LIMIT
      )
      if (stoppedRef.current) return

      const afterState = useAppStore.getState()
      if (
        afterState.realtimeSessionId ||
        afterState.symbol !== symbol ||
        afterState.timeframe !== timeframe
      ) {
        return
      }

      const nextBars = (dataRes.bars || []).slice().sort((a, b) => a.time - b.time)
      const mergedBars = mergeBars(afterState.bars, nextBars)
      if (mergedBars !== afterState.bars) {
        setBars(mergedBars)
        setBarsMeta(symbol, timeframe)
      }
      if (dataRes.syminfo) {
        setMarketSyminfo(dataRes.syminfo)
      }
    } catch {
      // Keep background refresh silent to avoid noisy banners during transient network issues.
    } finally {
      if (refreshInFlightRef.current === requestKey) {
        refreshInFlightRef.current = null
      }
    }
  }, [setBars, setBarsMeta, setMarketSyminfo, symbol, timeframe])

  useEffect(() => {
    if (realtimeSessionId) {
      return
    }

    const syncIfVisible = () => {
      if (document.visibilityState === 'hidden') {
        return
      }
      void refreshLatestBars()
    }

    syncIfVisible()

    const interval = window.setInterval(() => {
      if (document.visibilityState === 'hidden') {
        return
      }
      void refreshLatestBars()
    }, BACKGROUND_REFRESH_INTERVAL_MS)

    window.addEventListener('focus', syncIfVisible)
    document.addEventListener('visibilitychange', syncIfVisible)

    return () => {
      window.clearInterval(interval)
      window.removeEventListener('focus', syncIfVisible)
      document.removeEventListener('visibilitychange', syncIfVisible)
    }
  }, [realtimeSessionId, refreshLatestBars])

  return null
}
