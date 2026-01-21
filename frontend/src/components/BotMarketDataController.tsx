import { useCallback, useEffect, useRef } from 'react'
import { api } from '../lib/api'
import { RealtimeSocketClient } from '../lib/realtimeSocket'
import type { OhlcvBar } from '../store/appStore'
import { useBotChartStore } from '../store/botChartStore'
import { useBotWorkspaceStore } from '../store/botWorkspaceStore'
import { shallow } from 'zustand/shallow'

const INITIAL_HISTORY_LIMIT = 4000

export default function BotMarketDataController() {
  const { selectedBotId } = useBotWorkspaceStore(
    (state) => ({ selectedBotId: state.selectedBotId }),
    shallow
  )
  const {
    setSymbol,
    setTimeframe,
    setBars,
    setBarsMeta,
    setResult,
    updateLastBar,
    setMarketSyminfo,
    realtimeSessionId,
    setRealtimeSessionId,
    applyRealtimeDelta,
    applyRealtimeSnapshot,
    setScriptMetadata,
    reset,
  } = useBotChartStore(
    (state) => ({
      setSymbol: state.setSymbol,
      setTimeframe: state.setTimeframe,
      setBars: state.setBars,
      setBarsMeta: state.setBarsMeta,
      setResult: state.setResult,
      updateLastBar: state.updateLastBar,
      setMarketSyminfo: state.setMarketSyminfo,
      realtimeSessionId: state.realtimeSessionId,
      setRealtimeSessionId: state.setRealtimeSessionId,
      applyRealtimeDelta: state.applyRealtimeDelta,
      applyRealtimeSnapshot: state.applyRealtimeSnapshot,
      setScriptMetadata: state.setScriptMetadata,
      reset: state.reset,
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
      onError: () => undefined,
    })

    return () => {
      socket.disconnect()
    }
  }, [realtimeSessionId, applyRealtimeDelta, applyRealtimeSnapshot, handleBarUpdate])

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
    const loadBot = async () => {
      if (!selectedBotId) {
        if (sessionRef.current) {
          await api.realtimeStop(sessionRef.current)
          if (!stoppedRef.current) {
            setRealtimeSessionId(null)
          }
        }
        reset()
        return
      }
      try {
        setBars([])
        setBarsMeta(null, null)
        setResult(null)
        setScriptMetadata(null)

        if (sessionRef.current) {
          await api.realtimeStop(sessionRef.current)
          if (!stoppedRef.current) {
            setRealtimeSessionId(null)
          }
        }

        const bots = await api.listBots()
        const bot = bots.find((item) => item.id === selectedBotId)
        if (!bot) {
          reset()
          return
        }

        const botSymbol = bot.symbol
        const botTimeframe = bot.timeframe
        setSymbol(botSymbol)
        setTimeframe(botTimeframe)

        const dataRes = await api.getData(
          botSymbol,
          botTimeframe,
          undefined,
          undefined,
          INITIAL_HISTORY_LIMIT
        )
        if (stoppedRef.current) return
        const historyBars = dataRes.bars || []
        setBars(historyBars)
        setBarsMeta(botSymbol, botTimeframe)
        setMarketSyminfo(dataRes.syminfo ?? null)

        if (!bot.strategy_id) {
          return
        }
        const strategy = await api.getStrategy(bot.strategy_id)
        if (stoppedRef.current) return
        const compileRes = await api.compile(strategy.code, 'v5')
        setScriptMetadata(compileRes.script_metadata ?? null)

        const inputs =
          bot.config && typeof bot.config === 'object'
            ? (bot.config.inputs as Record<string, unknown> | undefined)
            : undefined

        if (historyBars.length > 0) {
          const realtimeRes = await api.realtimeStart({
            ir_id: compileRes.ir_id,
            symbol: botSymbol,
            timeframe: botTimeframe,
            history: historyBars,
            inputs,
          })
          setRealtimeSessionId(realtimeRes.session_id)
          applyRealtimeSnapshot(realtimeRes.snapshot)
        }
      } catch {
        reset()
      }
    }

    loadBot()

    return () => {
      stoppedRef.current = true
    }
  }, [
    selectedBotId,
    setBars,
    setBarsMeta,
    setResult,
    setRealtimeSessionId,
    setMarketSyminfo,
    setScriptMetadata,
    setSymbol,
    setTimeframe,
    applyRealtimeSnapshot,
    reset,
  ])

  return null
}
