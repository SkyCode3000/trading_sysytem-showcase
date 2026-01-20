import { useCallback, useEffect, useRef } from 'react'
import { api } from '../lib/api'
import { RealtimeSocketClient } from '../lib/realtimeSocket'
import { useAppStore } from '../store/appStore'

const INITIAL_HISTORY_LIMIT = 3000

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
  return Math.min(Math.max(Math.round(tfMs / 120), 250), 15000)
}

type TimeframeUnit = 'seconds' | 'minutes' | 'days' | 'weeks' | 'months'

const parseTimeframeSpec = (
  timeframe: string
): { unit: TimeframeUnit; multiplier: number } | null => {
  const trimmed = timeframe.trim()
  if (!trimmed) return null
  if (/T$/i.test(trimmed)) return null
  const match = trimmed.match(/^(\d+)?([a-zA-Z])?$/)
  if (!match) return null
  const value = Number(match[1] || 1)
  if (!Number.isFinite(value) || value <= 0) return null
  const unit = match[2] ?? 'm'
  switch (unit) {
    case 's':
    case 'S':
      return { unit: 'seconds', multiplier: value }
    case 'h':
    case 'H':
      return { unit: 'minutes', multiplier: value * 60 }
    case 'd':
    case 'D':
      return { unit: 'days', multiplier: value }
    case 'w':
    case 'W':
      return { unit: 'weeks', multiplier: value }
    case 'M':
      return { unit: 'months', multiplier: value }
    case 'm':
    default:
      return { unit: 'minutes', multiplier: value }
  }
}

const alignBarStart = (timeMs: number, spec: { unit: TimeframeUnit; multiplier: number }) => {
  if (!Number.isFinite(timeMs)) return null
  const { unit, multiplier } = spec
  switch (unit) {
    case 'seconds': {
      const stepMs = multiplier * 1000
      return Math.floor(timeMs / stepMs) * stepMs
    }
    case 'minutes': {
      const stepMs = multiplier * 60 * 1000
      return Math.floor(timeMs / stepMs) * stepMs
    }
    case 'days': {
      const date = new Date(timeMs)
      const utcMidnight = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate())
      const daysSinceEpoch = Math.floor(utcMidnight / 86_400_000)
      const alignedDays = Math.floor(daysSinceEpoch / multiplier) * multiplier
      return alignedDays * 86_400_000
    }
    case 'weeks': {
      const date = new Date(timeMs)
      const utcMidnight = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate())
      const dayOfWeek = new Date(utcMidnight).getUTCDay()
      const weekday = (dayOfWeek + 6) % 7
      const weekStart = utcMidnight - weekday * 86_400_000
      const epochMonday = Date.UTC(1970, 0, 5)
      const weeksSinceEpoch = Math.floor((weekStart - epochMonday) / (7 * 86_400_000))
      const alignedWeeks = Math.floor(weeksSinceEpoch / multiplier) * multiplier
      return epochMonday + alignedWeeks * 7 * 86_400_000
    }
    case 'months': {
      const date = new Date(timeMs)
      const year = date.getUTCFullYear()
      const month = date.getUTCMonth()
      const monthsSinceEpoch = (year - 1970) * 12 + month
      const alignedMonths = Math.floor(monthsSinceEpoch / multiplier) * multiplier
      const alignedYear = 1970 + Math.floor(alignedMonths / 12)
      const alignedMonth = alignedMonths % 12
      return Date.UTC(alignedYear, alignedMonth, 1)
    }
    default:
      return null
  }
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
    setMarketSyminfo,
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
  const lastTickTimeRef = useRef<number | null>(null)
  const lastTickSentRef = useRef<number | null>(null)
  const lastTickSignatureRef = useRef<string | null>(null)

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
    lastTickTimeRef.current = null
    lastTickSentRef.current = null
    lastTickSignatureRef.current = null
  }, [symbol, timeframe])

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

  const dispatchRealtimeTick = useCallback(
    async (request: Parameters<typeof api.realtimeTick>[0]) => {
      const socket = socketRef.current
      const sent =
        socket?.isOpenFor(request.session_id) &&
        socket.send({
          type: 'tick',
          time: request.time,
          price: request.price,
          volume: request.volume,
          bid: request.bid,
          ask: request.ask,
          is_confirmed: request.is_confirmed,
          chart_left_visible_bar_time: request.chart_left_visible_bar_time,
          chart_right_visible_bar_time: request.chart_right_visible_bar_time,
          include_snapshot: request.include_snapshot,
        })
      if (sent) return
      const updateRes = await api.realtimeTick(request)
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

  useEffect(() => {
    let timer: number | null = null
    const interval = pollingIntervalMs(timeframe)

    const pollLatest = async () => {
      if (pollingRef.current) return
      pollingRef.current = true
      try {
        const dataRes = await api.getData(symbol, timeframe, undefined, undefined, 2)
        const latestBars = dataRes.bars || []
        if (dataRes.syminfo) {
          setMarketSyminfo(dataRes.syminfo)
        }
        if (latestBars.length === 0) return
        const last = latestBars[latestBars.length - 1]
        const previous = barsRef.current[barsRef.current.length - 1]

        if (!previous) {
          setBars(latestBars)
        } else if (last.time === previous.time) {
          updateLastBar(last)
        } else if (last.time > previous.time) {
          const tfMs = timeframeToMs(timeframe)
          const gap = last.time - previous.time
          if (gap > tfMs) {
            const fillRes = await api.getData(
              symbol,
              timeframe,
              previous.time + tfMs,
              last.time,
              1000
            )
            const fillBars = fillRes.bars || []
            if (fillBars.length > 0) {
              appendBars(fillBars)
            } else {
              appendBars(latestBars)
            }
          } else {
            appendBars(latestBars)
          }
        }

        const sessionId = sessionRef.current
        const hasFreshTicks =
          lastTickSentRef.current !== null &&
          Date.now() - lastTickSentRef.current < 30_000
        if (sessionId && !hasFreshTicks) {
          if (last.time === previous?.time) {
            await dispatchRealtimeUpdate({
              session_id: sessionId,
              bar: last,
              is_new_bar: false,
              is_confirmed: false,
            })
          } else if (previous && last.time > previous.time) {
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
    setMarketSyminfo,
  ])

  useEffect(() => {
    const spec = parseTimeframeSpec(timeframe)
    if (!spec) return

    let timer: number | null = null
    let inFlight = false

    const pollTicks = async () => {
      if (inFlight) return
      inFlight = true
      try {
        const startTime = lastTickTimeRef.current !== null ? lastTickTimeRef.current : undefined
        const tickRes = await api.getMarketTicks(symbol, startTime, undefined, 1000)
        const ticks = tickRes.ticks || []
        if (ticks.length === 0) return

        const sortedTicks = ticks.slice().sort((a, b) => a.time - b.time)
        const filteredTicks = sortedTicks.filter((tick) => {
          const lastTime = lastTickTimeRef.current
          if (lastTime === null || tick.time > lastTime) {
            lastTickSignatureRef.current = `${tick.time}:${tick.price}:${tick.volume}`
            return true
          }
          if (tick.time < lastTime) return false
          const signature = `${tick.time}:${tick.price}:${tick.volume}`
          if (signature === lastTickSignatureRef.current) return false
          lastTickSignatureRef.current = signature
          return true
        })
        if (filteredTicks.length === 0) return
        lastTickTimeRef.current = filteredTicks[filteredTicks.length - 1].time

        const currentBars = barsRef.current
        if (currentBars.length === 0) return

        let lastBar = currentBars[currentBars.length - 1]
        let updatedBar = lastBar
        let previousBar: typeof lastBar | null = null
        let priorBarToUpdate: typeof lastBar | null = null
        const newBars: typeof lastBar[] = []

        const sessionId = sessionRef.current
        for (const tick of filteredTicks) {
          const barStart = alignBarStart(tick.time, spec)
          if (barStart === null) continue

          if (!lastBar || barStart > lastBar.time) {
            if (lastBar && !priorBarToUpdate) {
              priorBarToUpdate = updatedBar
            }
            const freshBar = {
              time: barStart,
              open: tick.price,
              high: tick.price,
              low: tick.price,
              close: tick.price,
              volume: tick.volume,
            }
            newBars.push(freshBar)
            lastBar = freshBar
            updatedBar = freshBar
          } else if (barStart === lastBar.time) {
            updatedBar = {
              ...lastBar,
              high: Math.max(lastBar.high, tick.price),
              low: Math.min(lastBar.low, tick.price),
              close: tick.price,
              volume: lastBar.volume + tick.volume,
            }
            lastBar = updatedBar
          }

          if (sessionId) {
            if (socketRef.current?.isOpenFor(sessionId)) {
              socketRef.current.send({
                type: 'tick',
                time: tick.time,
                price: tick.price,
                volume: tick.volume,
              })
            } else {
              await dispatchRealtimeTick({
                session_id: sessionId,
                time: tick.time,
                price: tick.price,
                volume: tick.volume,
              })
            }
          }
        }

        if (newBars.length > 0) {
          if (priorBarToUpdate) {
            updateLastBar(priorBarToUpdate)
          } else if (previousBar) {
            updateLastBar(previousBar)
          }
          appendBars(newBars)
        } else if (updatedBar && updatedBar.time === currentBars[currentBars.length - 1].time) {
          updateLastBar(updatedBar)
        }

        if (sessionId && filteredTicks.length > 0) {
          lastTickSentRef.current = Date.now()
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Tick update failed')
      } finally {
        inFlight = false
      }
    }

    timer = window.setInterval(pollTicks, 200)
    pollTicks()

    return () => {
      if (timer !== null) {
        window.clearInterval(timer)
      }
    }
  }, [symbol, timeframe, updateLastBar, appendBars, dispatchRealtimeTick, setError])

  return null
}
