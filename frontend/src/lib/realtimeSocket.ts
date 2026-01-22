import type { BarData, RealtimeDelta, RealtimeSnapshot } from './api'
import { API_BASE_URL } from './api'

export type RealtimeBarUpdate = {
  bar: BarData
  is_new_bar: boolean
  is_confirmed: boolean
  confirmed_bar?: BarData | null
}

type RealtimeWsMeta = {
  seq?: number
  server_time?: number
}

type RealtimeWsEnvelope = {
  type: string
  payload?: unknown
  seq?: number
  server_time?: number
  request_id?: string
}

export type RealtimeWsEvent =
  | ({ type: 'delta'; session_id: string; delta: RealtimeDelta } & RealtimeWsMeta)
  | ({ type: 'snapshot'; session_id: string; snapshot: RealtimeSnapshot } & RealtimeWsMeta)
  | ({ type: 'bar'; session_id: string } & RealtimeBarUpdate & RealtimeWsMeta)
  | ({ type: 'pong' } & RealtimeWsMeta)
  | ({ type: 'error'; message: string } & RealtimeWsMeta)

export type RealtimeWsRequest =
  | {
      type: 'update'
      bar: BarData
      is_new_bar: boolean
      is_confirmed: boolean
      bid?: number
      ask?: number
      chart_left_visible_bar_time?: number
      chart_right_visible_bar_time?: number
      include_snapshot?: boolean
    }
  | {
      type: 'tick'
      time: number
      price: number
      volume?: number
      bid?: number
      ask?: number
      is_confirmed?: boolean
      chart_left_visible_bar_time?: number
      chart_right_visible_bar_time?: number
      include_snapshot?: boolean
    }
  | { type: 'snapshot' }
  | { type: 'ping' }

export type RealtimeSocketHandlers = {
  onDelta: (delta: RealtimeDelta) => void
  onSnapshot: (snapshot: RealtimeSnapshot) => void
  onError: (message: string) => void
  onBar?: (update: RealtimeBarUpdate) => void
  onOpen?: () => void
  onClose?: () => void
}

const buildWsUrl = (path: string): string => {
  const base = new URL(API_BASE_URL)
  base.protocol = base.protocol === 'https:' ? 'wss:' : 'ws:'
  return new URL(path, base).toString()
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

const unwrapEnvelope = (data: unknown): RealtimeWsEnvelope | null => {
  if (!isRecord(data)) return null
  if (typeof data.type !== 'string') return null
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

const parseRealtimeEvent = (payload: string): RealtimeWsEvent | null => {
  try {
    const data = JSON.parse(payload)
    const envelope = unwrapEnvelope(data)
    if (!envelope) return null
    const payloadValue = envelope.payload
    const payloadObj = isRecord(payloadValue) ? payloadValue : {}
    const meta: RealtimeWsMeta = {
      seq:
        envelope.seq ??
        (isRecord(payloadValue) && typeof payloadValue.seq === 'number'
          ? payloadValue.seq
          : undefined),
      server_time:
        envelope.server_time ??
        (isRecord(payloadValue) && typeof payloadValue.server_time === 'number'
          ? payloadValue.server_time
          : undefined),
    }
    switch (envelope.type) {
      case 'delta':
        if (typeof payloadObj.session_id === 'string' && payloadObj.delta) {
          return {
            type: 'delta',
            session_id: payloadObj.session_id,
            delta: payloadObj.delta as RealtimeDelta,
            ...meta,
          }
        }
        return null
      case 'snapshot':
        if (typeof payloadObj.session_id === 'string' && payloadObj.snapshot) {
          return {
            type: 'snapshot',
            session_id: payloadObj.session_id,
            snapshot: payloadObj.snapshot as RealtimeSnapshot,
            ...meta,
          }
        }
        return null
      case 'bar':
        if (
          typeof payloadObj.session_id === 'string' &&
          payloadObj.bar &&
          typeof payloadObj.is_new_bar === 'boolean' &&
          typeof payloadObj.is_confirmed === 'boolean'
        ) {
          return {
            type: 'bar',
            session_id: payloadObj.session_id,
            bar: payloadObj.bar as BarData,
            is_new_bar: payloadObj.is_new_bar,
            is_confirmed: payloadObj.is_confirmed,
            confirmed_bar: (payloadObj.confirmed_bar as BarData | null | undefined) ?? null,
            ...meta,
          }
        }
        return null
      case 'pong':
        return { type: 'pong', ...meta }
      case 'error':
        if (typeof payloadObj.message === 'string') {
          return { type: 'error', message: payloadObj.message, ...meta }
        }
        return null
      default:
        return null
    }
  } catch {
    return null
  }
}

export class RealtimeSocketClient {
  private socket: WebSocket | null = null
  private sessionId: string | null = null
  private handlers: RealtimeSocketHandlers | null = null
  private reconnectAttempts = 0
  private reconnectTimer: number | null = null
  private shouldReconnect = false
  private lastSeq: number | null = null

  connect(sessionId: string, handlers: RealtimeSocketHandlers) {
    if (this.sessionId === sessionId && this.socket?.readyState === WebSocket.OPEN) {
      this.handlers = handlers
      return
    }
    this.disconnect()
    this.sessionId = sessionId
    this.handlers = handlers
    this.shouldReconnect = true
    this.lastSeq = null
    this.open()
  }

  send(request: RealtimeWsRequest): boolean {
    if (!this.socket || this.socket.readyState !== WebSocket.OPEN) return false
    this.socket.send(JSON.stringify(request))
    return true
  }

  isOpenFor(sessionId: string): boolean {
    return this.sessionId === sessionId && this.socket?.readyState === WebSocket.OPEN
  }

  disconnect() {
    this.shouldReconnect = false
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer)
      this.reconnectTimer = null
    }
    if (this.socket) {
      this.socket.onopen = null
      this.socket.onmessage = null
      this.socket.onclose = null
      this.socket.onerror = null
      this.socket.close()
      this.socket = null
    }
    this.sessionId = null
    this.handlers = null
    this.lastSeq = null
  }

  private open() {
    const sessionId = this.sessionId
    if (!sessionId || !this.handlers) return
    const wsUrl = buildWsUrl(`/v1/realtime/stream/${sessionId}`)
    const socket = new WebSocket(wsUrl)
    this.socket = socket

    socket.onopen = () => {
      if (this.socket !== socket) return
      this.reconnectAttempts = 0
      this.lastSeq = null
      this.handlers?.onOpen?.()
    }

    socket.onmessage = (event) => {
      if (this.socket !== socket) return
      const parsed = parseRealtimeEvent(event.data)
      if (!parsed) return
      if (!this.acceptSeq(parsed.seq)) return
      if (parsed.type === 'delta') {
        this.handlers?.onDelta(parsed.delta)
        return
      }
      if (parsed.type === 'snapshot') {
        this.handlers?.onSnapshot(parsed.snapshot)
        return
      }
      if (parsed.type === 'bar') {
        this.handlers?.onBar?.({
          bar: parsed.bar,
          is_new_bar: parsed.is_new_bar,
          is_confirmed: parsed.is_confirmed,
          confirmed_bar: parsed.confirmed_bar ?? null,
        })
        return
      }
      if (parsed.type === 'error') {
        this.handlers?.onError(parsed.message)
      }
    }

    socket.onclose = () => {
      if (this.socket !== socket) return
      this.handlers?.onClose?.()
      if (!this.shouldReconnect) return
      if (this.reconnectAttempts >= 5) return
      this.reconnectAttempts += 1
      const delay = Math.min(5000, 500 * 2 ** (this.reconnectAttempts - 1))
      this.reconnectTimer = window.setTimeout(() => this.open(), delay)
    }

    socket.onerror = () => {
      if (this.socket !== socket) return
      this.handlers?.onError('Realtime socket error')
    }
  }

  private acceptSeq(seq?: number): boolean {
    if (typeof seq !== 'number' || !Number.isFinite(seq)) return true
    if (this.lastSeq !== null && seq <= this.lastSeq) return false
    this.lastSeq = seq
    return true
  }
}
