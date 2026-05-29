import { API_BASE_URL } from './api'

export type WsEnvelope = {
  type: string
  payload?: unknown
  seq?: number
  server_time?: number
  request_id?: string
}

export type GatewayRequest =
  | { type: 'subscribe'; channel: 'realtime'; session_id: string }
  | { type: 'unsubscribe'; channel: 'realtime'; session_id: string }
  | { type: 'subscribe'; channel: 'app_events'; token: string }
  | { type: 'unsubscribe'; channel: 'app_events' }
  | { type: 'subscribe'; channel: 'system_monitor'; token: string }
  | { type: 'unsubscribe'; channel: 'system_monitor' }
  | { type: 'subscribe'; channel: 'server_logs'; token: string }
  | { type: 'unsubscribe'; channel: 'server_logs' }
  | { type: 'subscribe'; channel: 'sql_queries'; token: string }
  | { type: 'unsubscribe'; channel: 'sql_queries' }
  | { type: 'ai_chat'; token: string; request_id: string; payload: unknown }
  | { type: 'cancel_ai_chat'; request_id: string }
  | { type: 'ping' }

export type PendingAiRequest = {
  type: 'ai_chat'
  token: string
  request_id: string
  payload: unknown
}

export const AI_REQUEST_TIMEOUT_MS = 180_000

export const buildWsUrl = (path: string): string => {
  const base = new URL(API_BASE_URL)
  base.protocol = base.protocol === 'https:' ? 'wss:' : 'ws:'
  return new URL(path, base).toString()
}

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

export const unwrapEnvelope = (data: unknown): WsEnvelope | null => {
  if (!isRecord(data) || typeof data.type !== 'string') return null
  if ('payload' in data) {
    return {
      type: data.type,
      payload: data.payload,
      seq: typeof data.seq === 'number' ? data.seq : undefined,
      server_time: typeof data.server_time === 'number' ? data.server_time : undefined,
      request_id: typeof data.request_id === 'string' ? data.request_id : undefined,
    }
  }
  return {
    type: data.type,
    payload: data,
    seq: typeof data.seq === 'number' ? data.seq : undefined,
    server_time: typeof data.server_time === 'number' ? data.server_time : undefined,
  }
}

export const extractMeta = (envelope: WsEnvelope, payloadObj: Record<string, unknown> | null) => ({
  seq:
    envelope.seq ??
    (payloadObj && typeof payloadObj.seq === 'number' ? payloadObj.seq : undefined),
  server_time:
    envelope.server_time ??
    (payloadObj && typeof payloadObj.server_time === 'number' ? payloadObj.server_time : undefined),
})
