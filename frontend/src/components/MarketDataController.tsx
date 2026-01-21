import { useCallback, useEffect, useRef } from 'react'
import { api } from '../lib/api'
import { RealtimeSocketClient } from '../lib/realtimeSocket'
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
    setRealtimeSessionId,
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
      setRealtimeSessionId: state.setRealtimeSessionId,
      applyRealtimeDelta: state.applyRealtimeDelta,
      applyRealtimeSnapshot: state.applyRealtimeSnapshot,
    }),
    shallow
  )

  const sessionRef = useRef(realtimeSessionId)
  const stoppedRef = useRef(false)
  const socketRef = useRef<RealtimeSocketClient | null>(null)

  if (!socketRef.current) {
    socketRef.current = new RealtimeSocketClient()
  }

  useEffect(() => {
    sessionRef.current = realtimeSessionId
  }, [realtimeSessionId])

  const handleBarUpdate = useCallback(
    (update: { bar: OhlcvBar; is_new_bar: boolean; confirmed_bar?: OhlcvBar | null }) => {
      if (update.confirmed_bar) {
        updateLastBar(update.confirmed_bar)
      }
      updateLastBar(update.bar)
    },
    [updateLastBar]
  )

  useEffect(() => {
    const socket = socketRef.current
    if (!socket) return
    if (!realtimeSessionId) {
      socket.disconnect()
      return
    }

    socket.connect(realtimeSessionId, {
      onDelta: applyRealtimeDelta,
      onSnapshot: applyRealtimeSnapshot,
      onBar: handleBarUpdate,
      onError: (message) => setError(message),
    })

    return () => {
      socket.disconnect()
    }
  }, [realtimeSessionId, applyRealtimeDelta, applyRealtimeSnapshot, handleBarUpdate, setError])

  useEffect(() => {
    const socket = socketRef.current
    if (!socket || !realtimeSessionId) return
    const timer = window.setInterval(() => {
      if (socket.isOpenFor(realtimeSessionId)) {
        socket.send({ type: 'ping' })
      }
    }, 20000)
    return () => window.clearInterval(timer)
  }, [realtimeSessionId])

  useEffect(() => {
    stoppedRef.current = false
    const loadInitial = async () => {
      try {
        setBars([])
        setBarsMeta(symbol, timeframe)
        setResult(null)
        if (sessionRef.current) {
          await api.realtimeStop(sessionRef.current)
          if (!stoppedRef.current) {
            setRealtimeSessionId(null)
          }
        }
        const dataRes = await api.getData(symbol, timeframe, undefined, undefined, INITIAL_HISTORY_LIMIT)
        if (stoppedRef.current) return
        setBars(dataRes.bars || [])
        setBarsMeta(symbol, timeframe)
        setMarketSyminfo(dataRes.syminfo ?? null)
      } catch (err) {
        if (!stoppedRef.current) {
          setError(err instanceof Error ? err.message : 'Failed to load market data')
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
    setRealtimeSessionId,
    setMarketSyminfo,
  ])

  return null
}
