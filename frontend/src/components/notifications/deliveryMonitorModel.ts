import type { DeliveryEventSummary } from '../../lib/api'

export type DeliveryMonitorTone = 'success' | 'warning' | 'danger' | 'neutral'

export const deliveryStatusTone = (status: string): DeliveryMonitorTone => {
  switch (status) {
    case 'sent':
      return 'success'
    case 'retrying':
    case 'queued':
      return 'warning'
    case 'failed':
    case 'canceled':
      return 'danger'
    default:
      return 'neutral'
  }
}

export const formatDeliveryTime = (value?: number | null) => {
  if (value == null) return '-'
  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value))
}

export const latestTelegramDelivery = (events: DeliveryEventSummary[]) =>
  events.find((event) => event.channel === 'telegram') ?? events[0] ?? null

export const payloadPreviewText = (event: DeliveryEventSummary) => {
  const text = event.payload_preview.text
  return typeof text === 'string' && text.trim()
    ? text.trim()
    : `${event.event_kind}${event.source_kind ? ` / ${event.source_kind}` : ''}`
}

export const compactDestination = (event: DeliveryEventSummary) => {
  const ref = event.destination_ref
  if (ref.length <= 18) return ref
  return `${ref.slice(0, 8)}...${ref.slice(-6)}`
}

export const providerResponseText = (event: DeliveryEventSummary) => {
  if (!event.provider_response) return ''
  return JSON.stringify(event.provider_response, null, 2)
}
