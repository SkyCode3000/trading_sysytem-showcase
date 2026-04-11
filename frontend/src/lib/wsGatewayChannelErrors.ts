import type { AppEventsHandlers } from './appEventsSocket'
import type { RealtimeSocketHandlers } from './realtimeSocket'
import type { SystemMonitorSample, SystemMonitorSnapshot } from './systemMonitor'

type SystemMonitorTarget = {
  handlers: {
    onError?: (message: string) => void
    onSnapshot: (snapshot: SystemMonitorSnapshot) => void
    onUpdate: (sample: SystemMonitorSample) => void
  }
} | null

export const handleGatewayErrorMessage = ({
  appEvents,
  emitError,
  payloadObj,
  realtimeSubs,
  systemMonitor,
  type,
}: {
  appEvents: { handlers: AppEventsHandlers } | null
  emitError: (message: string) => void
  payloadObj: Record<string, unknown> | null
  realtimeSubs: Map<string, RealtimeSocketHandlers>
  systemMonitor: SystemMonitorTarget
  type: string
}) => {
  if (type !== 'error') return false

  const message =
    (payloadObj && typeof payloadObj.message === 'string' ? payloadObj.message : null) ??
    'WebSocket error'
  const channel = payloadObj && typeof payloadObj.channel === 'string' ? payloadObj.channel : null
  const sessionId =
    payloadObj && typeof payloadObj.session_id === 'string' ? payloadObj.session_id : null
  if (channel === 'app_events') {
    appEvents?.handlers.onError?.(message)
    return true
  }
  if (channel === 'system_monitor') {
    systemMonitor?.handlers.onError?.(message)
    return true
  }
  if (sessionId && realtimeSubs.get(sessionId)) {
    realtimeSubs.get(sessionId)?.onError(message)
    return true
  }
  emitError(message)
  return true
}
