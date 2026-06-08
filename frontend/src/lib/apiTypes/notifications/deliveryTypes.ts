

export interface DeliveryEventSummary {
  id: string
  evidence_url: string
  channel: string
  destination_kind: string
  destination_ref: string
  event_kind: string
  source_kind?: string | null
  source_id?: string | null
  correlation_id?: string | null
  idempotency_key?: string | null
  payload_hash: string
  payload_preview: Record<string, unknown>
  status: string
  attempt_count: number
  retryable: boolean
  max_attempts: number
  provider_status?: number | null
  provider_message_id?: string | null
  provider_response?: Record<string, unknown> | null
  error_message?: string | null
  latency_ms?: number | null
  next_attempt_at?: number | null
  last_attempt_at?: number | null
  created_at: number
  updated_at: number
  sent_at?: number | null
  failed_at?: number | null
  canceled_at?: number | null
}

export interface DeliveryEventsResponse {
  events: DeliveryEventSummary[]
}

export interface DeliveryEventsQuery {
  limit?: number
  channel?: string
  status?: string
  source_kind?: string
  source_id?: string
}
