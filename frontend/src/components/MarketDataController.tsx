import { useCallback, useEffect, useRef } from 'react'
import { api } from '../lib/api'
import { RealtimeSocketClient } from '../lib/realtimeSocket'
import { useAppStore } from '../store/appStore'

const INITIAL_HISTORY_LIMIT = 1000

const timeframeToMs = (timeframe: string): number => {
  const match = timeframe.trim().match(/^(\d+)([a-zA-Z])?$/)
  if (!match) return 60_000
  const value = Number(match[1])
  const unit = match[2] ?? 'm'
  if (!Number.isFinite(value) || value <= 0) return 60_000
  switch (unit) {
    case 's':
    case 'S':
      return value * 1000
    case 'h':
    case 'H':
      return value * 60 * 60 * 1000
    case 'd':
    case 'D':
      return value * 24 * 60 * 60 * 1000
    case 'w':
    case 'W':
      return value * 7 * 24 * 60 * 60 * 1000
    case 'M':
      return value * 30 * 24 * 60 * 60 * 1000
    default:
      return value * 60 * 1000
  }
}

const pollingIntervalMs = (timeframe: string): number => {
  const tfMs = timeframeToMs(timeframe)
  return Math.min(Math.max(Math.round(tfMs / 10), 2000), 30000)
}

export default function MarketDataController() {
  const {
    symbol,
    timeframe,
    setBars,
    setBarsMeta,
    setResult,
    setError,
    updateLastBar,
    appendBars,
    bars,
    realtimeSessionId,
    setRealtimeSessionId,
    applyRealtimeDelta,
    applyRealtimeSnapshot,
  } = useAppStore()

  const barsRef = useRef(bars)
  const sessionRef = useRef(realtimeSessionId)
  const pollingRef = useRef(false)
  const stoppedRef = useRef(false)
  const socketRef = useRef<RealtimeSocketClient | null>(null)

  if (!socketRef.current) {
    socketRef.current = new RealtimeSocketClient()
  }

  useEffect(() => {
    barsRef.current = bars
  }, [bars])

  useEffect(() => {
    sessionRef.current = realtimeSessionId
  }, [realtimeSessionId])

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
      onError: (message) => setError(message),
    })

    return () => {
      socket.disconnect()
    }
  }, [realtimeSessionId, applyRealtimeDelta, applyRealtimeSnapshot, setError])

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

  const dispatchRealtimeUpdate = useCallback(
    async (request: Parameters<typeof api.realtimeUpdate>[0]) => {
      const socket = socketRef.current
      const sent =
        socket?.isOpenFor(request.session_id) &&
        socket.send({
          type: 'update',
          bar: request.bar,
          is_new_bar: request.is_new_bar,
          is_confirmed: request.is_confirmed,
          bid: request.bid,
          ask: request.ask,
          chart_left_visible_bar_time: request.chart_left_visible_bar_time,
          chart_right_visible_bar_time: request.chart_right_visible_bar_time,
          include_snapshot: request.include_snapshot,
        })
      if (sent) return
      const updateRes = await api.realtimeUpdate(request)
      applyRealtimeDelta(updateRes.delta)
      if (updateRes.snapshot) {
        applyRealtimeSnapshot(updateRes.snapshot)
      }
    },
    [applyRealtimeDelta, applyRealtimeSnapshot]
  )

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
  }, [symbol, timeframe, setBars, setBarsMeta, setResult, setError, setRealtimeSessionId])

  useEffect(() => {
    let timer: number | null = null
    const interval = pollingIntervalMs(timeframe)

    const pollLatest = async () => {
      if (pollingRef.current) return
      pollingRef.current = true
      try {
        const dataRes = await api.getData(symbol, timeframe, undefined, undefined, 2)
        const latestBars = dataRes.bars || []
        if (latestBars.length === 0) return
        const last = latestBars[latestBars.length - 1]
        const previous = barsRef.current[barsRef.current.length - 1]

        if (!previous) {
          setBars(latestBars)
        } else if (last.time === previous.time) {
          updateLastBar(last)
          const sessionId = sessionRef.current
          if (sessionId) {
            await dispatchRealtimeUpdate({
              session_id: sessionId,
              bar: last,
              is_new_bar: false,
              is_confirmed: false,
            })
          }
        } else if (last.time > previous.time) {
          appendBars(latestBars)
          const sessionId = sessionRef.current
          if (sessionId) {
            await dispatchRealtimeUpdate({
              session_id: sessionId,
              bar: previous,
              is_new_bar: false,
              is_confirmed: true,
            })
            await dispatchRealtimeUpdate({
              session_id: sessionId,
              bar: last,
              is_new_bar: true,
              is_confirmed: false,
            })
          }
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Realtime update failed')
      } finally {
        pollingRef.current = false
      }
    }

    timer = window.setInterval(pollLatest, interval)
    pollLatest()

    return () => {
      if (timer !== null) {
        window.clearInterval(timer)
      }
    }
  }, [
    symbol,
    timeframe,
    setBars,
    appendBars,
    updateLastBar,
    setError,
    dispatchRealtimeUpdate,
  ])

  return null
}
