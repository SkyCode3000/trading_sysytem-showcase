import { useEffect } from 'react'
import { gatewaySocket } from '../lib/wsGatewaySocket'
import type { OhlcvBar } from '../store/appStore'
import type { BotChartState } from '../store/botChartStore.types'

type RealtimeBarUpdate = {
  bar: OhlcvBar
  is_new_bar: boolean
  confirmed_bar?: OhlcvBar | null
}

type UseBotRealtimeGatewaySubscriptionArgs = {
  realtimeSessionId: string | null
  applyRealtimeDelta: BotChartState['applyRealtimeDelta']
  applyRealtimeSnapshot: BotChartState['applyRealtimeSnapshot']
  onBarUpdate: (update: RealtimeBarUpdate) => void
}

export function useBotRealtimeGatewaySubscription({
  realtimeSessionId,
  applyRealtimeDelta,
  applyRealtimeSnapshot,
  onBarUpdate,
}: UseBotRealtimeGatewaySubscriptionArgs) {
  useEffect(() => {
    if (!realtimeSessionId) {
      return
    }

    gatewaySocket.subscribeRealtime(realtimeSessionId, {
      onDelta: applyRealtimeDelta,
      onSnapshot: applyRealtimeSnapshot,
      onBar: onBarUpdate,
      onError: () => undefined,
    })

    return () => {
      gatewaySocket.unsubscribeRealtime(realtimeSessionId)
    }
  }, [realtimeSessionId, applyRealtimeDelta, applyRealtimeSnapshot, onBarUpdate])

  useEffect(() => {
    if (!realtimeSessionId) return
    const timer = window.setInterval(() => {
      gatewaySocket.ping()
    }, 20000)
    return () => window.clearInterval(timer)
  }, [realtimeSessionId])
}
