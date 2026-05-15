import { useEffect } from 'react'
import { authTokens } from '../lib/authTokens'
import type { AppEvent } from '../lib/appEventsSocket'
import { applyBacktestProgressEvent } from '../lib/backtestProgressEvents'
import { gatewaySocket } from '../lib/wsGatewaySocket'
import { useAuthStore } from '../store/authStore'
import { useAppEventsStore } from '../store/appEventsStore'
import { useNotificationsStore } from '../store/notificationsStore'
import { shallow } from 'zustand/shallow'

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
  useEffect(() => {
    if (!user) {
      gatewaySocket.unsubscribeAppEvents()
      return
    }
    gatewaySocket.subscribeAppEvents(() => authTokens.getAccessToken(), {
      onEvent: (event: AppEvent) => {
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
      },
    })
    return () => {
      gatewaySocket.unsubscribeAppEvents()
    }
  }, [
    user,
    applyScriptCompileUpdate,
    applyOptimizerUpdate,
    applyBotUpdate,
    applyTradingViewCollectorUpdate,
    applyTradingViewRunUpdate,
    applyTradingViewImportUpsert,
    applyTradingViewIgnoredAttemptUpsert,
    applyIncomingNotification,
  ])

  return null
}
