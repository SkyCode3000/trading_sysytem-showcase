import type { BarData, RealtimeDelta, RealtimeSnapshot } from './api'
import type { RealtimeBarUpdate, RealtimeSocketHandlers } from './realtimeSocket'

export const handleRealtimeGatewayMessage = ({
  payloadObj,
  realtimeSubs,
  type,
}: {
  payloadObj: Record<string, unknown> | null
  realtimeSubs: Map<string, RealtimeSocketHandlers>
  type: string
}) => {
  if (type === 'delta' && payloadObj) {
    if (typeof payloadObj.session_id === 'string' && payloadObj.delta) {
      const handlers = realtimeSubs.get(payloadObj.session_id)
      handlers?.onDelta(payloadObj.delta as RealtimeDelta)
    }
    return true
  }

  if (type === 'snapshot' && payloadObj) {
    if (typeof payloadObj.session_id === 'string' && payloadObj.snapshot) {
      const handlers = realtimeSubs.get(payloadObj.session_id)
      handlers?.onSnapshot(payloadObj.snapshot as RealtimeSnapshot)
    }
    return true
  }

  if (type === 'bar' && payloadObj) {
    if (
      typeof payloadObj.session_id === 'string' &&
      payloadObj.bar &&
      typeof payloadObj.is_new_bar === 'boolean' &&
      typeof payloadObj.is_confirmed === 'boolean'
    ) {
      const handlers = realtimeSubs.get(payloadObj.session_id)
      const update: RealtimeBarUpdate = {
        bar: payloadObj.bar as BarData,
        is_new_bar: payloadObj.is_new_bar,
        is_confirmed: payloadObj.is_confirmed,
        confirmed_bar: (payloadObj.confirmed_bar as BarData | null | undefined) ?? null,
      }
      handlers?.onBar?.(update)
    }
    return true
  }

  return false
}
