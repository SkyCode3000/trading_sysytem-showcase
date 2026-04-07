import { useEffect } from 'react'
import { authTokens } from '../lib/authTokens'
import type { AppEvent } from '../lib/appEventsSocket'
import { gatewaySocket } from '../lib/wsGatewaySocket'
import { useAuthStore } from '../store/authStore'
import { useAppEventsStore } from '../store/appEventsStore'
import { useNotificationsStore } from '../store/notificationsStore'
import { shallow } from 'zustand/shallow'

export default function AppEventsController() {
  const { user } = useAuthStore((state) => ({ user: state.user }), shallow)
  const { applyStrategyCompileUpdate, applyOptimizerUpdate, applyBotUpdate } = useAppEventsStore(
    (state) => ({
      applyStrategyCompileUpdate: state.applyStrategyCompileUpdate,
      applyOptimizerUpdate: state.applyOptimizerUpdate,
      applyBotUpdate: state.applyBotUpdate,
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
        if (event.type === 'strategy_compile_update') {
          applyStrategyCompileUpdate(event)
          return
        }
        if (event.type === 'optimizer_update') {
          applyOptimizerUpdate(event)
          return
        }
        if (event.type === 'bot_update') {
          applyBotUpdate(event)
          return
        }
        if (event.type === 'notification_created') {
          applyIncomingNotification(event.notification)
        }
      },
    })
    return () => {
      gatewaySocket.unsubscribeAppEvents()
    }
  }, [user, applyStrategyCompileUpdate, applyOptimizerUpdate, applyBotUpdate, applyIncomingNotification])

  return null
}
