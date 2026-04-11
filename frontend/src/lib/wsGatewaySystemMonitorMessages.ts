import type { SystemMonitorSample, SystemMonitorSnapshot } from './systemMonitor'

type SystemMonitorTarget = {
  handlers: {
    onSnapshot: (snapshot: SystemMonitorSnapshot) => void
    onUpdate: (sample: SystemMonitorSample) => void
  }
} | null

export const handleSystemMonitorGatewayMessage = ({
  payloadObj,
  systemMonitor,
  type,
}: {
  payloadObj: Record<string, unknown> | null
  systemMonitor: SystemMonitorTarget
  type: string
}) => {
  if (type === 'system_monitor_snapshot' && payloadObj && payloadObj.snapshot) {
    systemMonitor?.handlers.onSnapshot(payloadObj.snapshot as SystemMonitorSnapshot)
    return true
  }

  if (type === 'system_monitor_update' && payloadObj && payloadObj.sample) {
    systemMonitor?.handlers.onUpdate(payloadObj.sample as SystemMonitorSample)
    return true
  }

  return false
}
