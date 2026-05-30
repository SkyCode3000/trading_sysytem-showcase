import { useCallback, useEffect, useMemo, useRef } from 'react'
import { unstable_batchedUpdates } from 'react-dom'
import { authTokens } from '../lib/authTokens'
import type { AppEvent } from '../lib/appEventsSocket'
import { coalesceAppEvents } from '../lib/appEventCoalescing'
import { applyBacktestProgressEvent } from '../lib/backtestProgressEvents'
import { canReadNotifications } from '../lib/uiAccess'
import { gatewaySocket } from '../lib/wsGatewaySocket'
import { useAuthStore } from '../store/authStore'
import { useAppEventsStore } from '../store/appEventsStore'
import { useNotificationsStore } from '../store/notificationsStore'
import { shallow } from 'zustand/shallow'

export default function AppEventsController() {
  const { user } = useAuthStore((state) => ({ user: state.user }), shallow)
  const viewer = useMemo(
    () => (user ? { isAdmin: user.isAdmin, permissions: user.permissions } : null),
    [user],
  )
  const canApplyNotifications = canReadNotifications(viewer)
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
      if (!canApplyNotifications) return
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
    canApplyNotifications,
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
