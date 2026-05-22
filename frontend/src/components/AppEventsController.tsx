import { useCallback, useEffect, useRef } from 'react'
import { unstable_batchedUpdates } from 'react-dom'
import { authTokens } from '../lib/authTokens'
import type { AppEvent } from '../lib/appEventsSocket'
import { applyBacktestProgressEvent } from '../lib/backtestProgressEvents'
import { gatewaySocket } from '../lib/wsGatewaySocket'
import { useAuthStore } from '../store/authStore'
import { useAppEventsStore } from '../store/appEventsStore'
import { useNotificationsStore } from '../store/notificationsStore'
import { shallow } from 'zustand/shallow'

const coalescedEventKey = (event: AppEvent): string | null => {
  if (event.type === 'bot_update') return `${event.type}:${event.bot_id}`
  if (event.type === 'backtest_progress') return `${event.type}:${event.run_id}`
  if (event.type === 'optimizer_update') return `${event.type}:${event.run_id}`
  if (event.type === 'script_compile_update') return `${event.type}:${event.script_id}`
  if (event.type === 'tradingview_collector_update') return event.type
  if (event.type === 'tradingview_run_update') return event.type
  return null
}

export const coalesceAppEvents = (events: AppEvent[]): AppEvent[] => {
  const result: AppEvent[] = []
  const indexByKey = new Map<string, number>()
  events.forEach((event) => {
    const key = coalescedEventKey(event)
    if (!key) {
      result.push(event)
      return
    }
    const existingIndex = indexByKey.get(key)
    if (existingIndex === undefined) {
      indexByKey.set(key, result.length)
      result.push(event)
      return
    }
    result[existingIndex] = event
  })
  return result
}

export default function AppEventsController() {
  const { user } = useAuthStore((state) => ({ user: state.user }), shallow)
  const {
    applyScriptCompileUpdate,
    applyOptimizerUpdate,
    applyBotUpdate,
    applyTradingViewCollectorUpdate,
    applyTradingViewRunUpdate,
    applyTradingViewImportUpsert,
    applyTradingViewIgnoredAttemptUpsert,
  } = useAppEventsStore(
    (state) => ({
      applyScriptCompileUpdate: state.applyScriptCompileUpdate,
      applyOptimizerUpdate: state.applyOptimizerUpdate,
      applyBotUpdate: state.applyBotUpdate,
      applyTradingViewCollectorUpdate: state.applyTradingViewCollectorUpdate,
      applyTradingViewRunUpdate: state.applyTradingViewRunUpdate,
      applyTradingViewImportUpsert: state.applyTradingViewImportUpsert,
      applyTradingViewIgnoredAttemptUpsert: state.applyTradingViewIgnoredAttemptUpsert,
    }),
    shallow
  )
  const { applyIncomingNotification } = useNotificationsStore(
    (state) => ({
      applyIncomingNotification: state.applyIncomingNotification,
    }),
    shallow
  )
  const pendingEventsRef = useRef<AppEvent[]>([])
  const flushFrameRef = useRef<number | null>(null)

  const applyEvent = useCallback((event: AppEvent) => {
    if (event.type === 'script_compile_update') {
      applyScriptCompileUpdate(event)
      return
    }
    if (event.type === 'optimizer_update') {
      applyOptimizerUpdate(event)
      return
    }
    if (event.type === 'backtest_progress') {
      applyBacktestProgressEvent(event)
      return
    }
    if (event.type === 'bot_update') {
      applyBotUpdate(event)
      return
    }
    if (event.type === 'notification_created') {
      applyIncomingNotification(event.notification)
      return
    }
    if (event.type === 'tradingview_collector_update') {
      applyTradingViewCollectorUpdate(event.snapshot)
      return
    }
    if (event.type === 'tradingview_run_update') {
      applyTradingViewRunUpdate(event.snapshot)
      return
    }
    if (event.type === 'tradingview_import_upserted') {
      applyTradingViewImportUpsert({
        item: event.item,
        queued_compile: event.queued_compile,
        outcome: event.outcome,
      })
      return
    }
    if (event.type === 'tradingview_ignored_attempt_upserted') {
      applyTradingViewIgnoredAttemptUpsert({
        item: event.item,
      })
    }
  }, [
    applyBotUpdate,
    applyIncomingNotification,
    applyOptimizerUpdate,
    applyScriptCompileUpdate,
    applyTradingViewCollectorUpdate,
    applyTradingViewIgnoredAttemptUpsert,
    applyTradingViewImportUpsert,
    applyTradingViewRunUpdate,
  ])

  const flushPendingEvents = useCallback(() => {
    flushFrameRef.current = null
    const events = pendingEventsRef.current
    pendingEventsRef.current = []
    if (events.length === 0) return
    unstable_batchedUpdates(() => {
      coalesceAppEvents(events).forEach(applyEvent)
    })
  }, [applyEvent])

  const enqueueEvent = useCallback((event: AppEvent) => {
    pendingEventsRef.current.push(event)
    if (flushFrameRef.current !== null) return
    flushFrameRef.current = window.requestAnimationFrame(flushPendingEvents)
  }, [flushPendingEvents])

  useEffect(() => {
    if (!user) {
      gatewaySocket.unsubscribeAppEvents()
      return
    }
    gatewaySocket.subscribeAppEvents(() => authTokens.getAccessToken(), {
      onEvent: enqueueEvent,
    })
    return () => {
      gatewaySocket.unsubscribeAppEvents()
    }
  }, [
    user,
    enqueueEvent,
  ])

  useEffect(() => {
    return () => {
      if (flushFrameRef.current !== null) {
        window.cancelAnimationFrame(flushFrameRef.current)
        flushFrameRef.current = null
      }
      pendingEventsRef.current = []
    }
  }, [])

  return null
}
