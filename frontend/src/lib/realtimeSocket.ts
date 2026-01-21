import type { BarData, RealtimeDelta, RealtimeSnapshot } from './api'
import { API_BASE_URL } from './api'

export type RealtimeBarUpdate = {
  bar: BarData
  is_new_bar: boolean
  is_confirmed: boolean
  confirmed_bar?: BarData | null
}

export type RealtimeWsEvent =
  | { type: 'delta'; session_id: string; delta: RealtimeDelta }
  | { type: 'snapshot'; session_id: string; snapshot: RealtimeSnapshot }
  | { type: 'bar'; session_id: string } & RealtimeBarUpdate
  | { type: 'pong' }
  | { type: 'error'; message: string }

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

const parseRealtimeEvent = (payload: string): RealtimeWsEvent | null => {
  try {
    const data = JSON.parse(payload)
    if (!data || typeof data !== 'object') return null
    switch (data.type) {
      case 'delta':
        if (typeof data.session_id === 'string' && data.delta) return data as RealtimeWsEvent
        return null
      case 'snapshot':
        if (typeof data.session_id === 'string' && data.snapshot) return data as RealtimeWsEvent
        return null
      case 'bar':
        if (typeof data.session_id === 'string' && data.bar) return data as RealtimeWsEvent
        return null
      case 'pong':
        return { type: 'pong' }
      case 'error':
        if (typeof data.message === 'string') return data as RealtimeWsEvent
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

  connect(sessionId: string, handlers: RealtimeSocketHandlers) {
    if (this.sessionId === sessionId && this.socket?.readyState === WebSocket.OPEN) {
      this.handlers = handlers
      return
    }
    this.disconnect()
    this.sessionId = sessionId
    this.handlers = handlers
    this.shouldReconnect = true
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
      this.handlers?.onOpen?.()
    }

    socket.onmessage = (event) => {
      if (this.socket !== socket) return
      const parsed = parseRealtimeEvent(event.data)
      if (!parsed) return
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
}
