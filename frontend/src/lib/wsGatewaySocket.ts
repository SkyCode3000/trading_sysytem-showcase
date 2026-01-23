import type { BarData, RealtimeDelta, RealtimeSnapshot } from './api'
import { API_BASE_URL } from './api'
import type { AppEventsHandlers, BotUpdateEvent, OptimizerUpdateEvent } from './appEventsSocket'
import type { RealtimeBarUpdate, RealtimeSocketHandlers } from './realtimeSocket'

type WsEnvelope = {
  type: string
  payload?: unknown
  seq?: number
  server_time?: number
  request_id?: string
}

type GatewayRequest =
  | { type: 'subscribe'; channel: 'realtime'; session_id: string }
  | { type: 'unsubscribe'; channel: 'realtime'; session_id: string }
  | { type: 'subscribe'; channel: 'app_events'; token: string }
  | { type: 'unsubscribe'; channel: 'app_events' }
  | { type: 'ping' }

type RealtimeHandlers = RealtimeSocketHandlers

type AppHandlers = AppEventsHandlers

const buildWsUrl = (path: string): string => {
  const base = new URL(API_BASE_URL)
  base.protocol = base.protocol === 'https:' ? 'wss:' : 'ws:'
  return new URL(path, base).toString()
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

const unwrapEnvelope = (data: unknown): WsEnvelope | null => {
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

const extractMeta = (envelope: WsEnvelope, payloadObj: Record<string, unknown> | null) => ({
  seq:
    envelope.seq ??
    (payloadObj && typeof payloadObj.seq === 'number' ? payloadObj.seq : undefined),
  server_time:
    envelope.server_time ??
    (payloadObj && typeof payloadObj.server_time === 'number' ? payloadObj.server_time : undefined),
})

export class WsGatewaySocketClient {
  private socket: WebSocket | null = null
  private realtimeSubs = new Map<string, RealtimeHandlers>()
  private appEvents: { tokenProvider: () => string | null; handlers: AppHandlers } | null = null
  private reconnectAttempts = 0
  private reconnectTimer: number | null = null
  private shouldReconnect = false
  private lastSeq: number | null = null

  subscribeRealtime(sessionId: string, handlers: RealtimeHandlers) {
    if (!sessionId) return
    console.log('[WsGateway] subscribeRealtime called', sessionId, 'socket state:', this.socket?.readyState)
    this.realtimeSubs.set(sessionId, handlers)
    this.shouldReconnect = true
    this.ensureOpen()
    this.sendSubscribeRealtime(sessionId)
  }

  unsubscribeRealtime(sessionId: string) {
    if (!sessionId) return
    this.realtimeSubs.delete(sessionId)
    this.send({ type: 'unsubscribe', channel: 'realtime', session_id: sessionId })
    this.maybeClose()
  }

  subscribeAppEvents(tokenProvider: () => string | null, handlers: AppHandlers) {
    this.appEvents = { tokenProvider, handlers }
    this.shouldReconnect = true
    this.ensureOpen()
    this.sendSubscribeAppEvents()
  }

  unsubscribeAppEvents() {
    this.appEvents = null
    this.send({ type: 'unsubscribe', channel: 'app_events' })
    this.maybeClose()
  }

  isOpen(): boolean {
    return this.socket?.readyState === WebSocket.OPEN
  }

  ping(): boolean {
    return this.send({ type: 'ping' })
  }

  private hasSubscriptions(): boolean {
    return this.realtimeSubs.size > 0 || this.appEvents !== null
  }

  private ensureOpen() {
    if (this.socket && this.socket.readyState === WebSocket.OPEN) return
    if (this.socket && this.socket.readyState === WebSocket.CONNECTING) return
    this.open()
  }

  private maybeClose() {
    if (this.hasSubscriptions()) return
    this.disconnect()
  }

  private disconnect() {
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
    this.lastSeq = null
  }

  private open() {
    if (!this.hasSubscriptions()) return
    const wsUrl = buildWsUrl('/v1/ws')
    const socket = new WebSocket(wsUrl)
    this.socket = socket

    socket.onopen = () => {
      if (this.socket !== socket) return
      console.log('[WsGateway] Socket opened, realtimeSubs:', Array.from(this.realtimeSubs.keys()))
      this.reconnectAttempts = 0
      this.lastSeq = null
      for (const handlers of this.realtimeSubs.values()) {
        handlers.onOpen?.()
      }
      this.appEvents?.handlers.onOpen?.()
      this.resubscribe()
    }

    socket.onmessage = (event) => {
      if (this.socket !== socket) return
      this.handleMessage(event.data)
    }

    socket.onclose = () => {
      if (this.socket !== socket) return
      for (const handlers of this.realtimeSubs.values()) {
        handlers.onClose?.()
      }
      this.appEvents?.handlers.onClose?.()
      if (!this.shouldReconnect || !this.hasSubscriptions()) return
      if (this.reconnectAttempts >= 5) return
      this.reconnectAttempts += 1
      const delayBase = Math.min(5000, 500 * 2 ** (this.reconnectAttempts - 1))
      const jitter = Math.floor(Math.random() * 250)
      this.reconnectTimer = window.setTimeout(() => this.open(), delayBase + jitter)
    }

    socket.onerror = () => {
      if (this.socket !== socket) return
      this.emitError('Gateway socket error')
    }
  }

  private resubscribe() {
    if (this.appEvents) {
      this.sendSubscribeAppEvents()
    }
    for (const sessionId of this.realtimeSubs.keys()) {
      this.sendSubscribeRealtime(sessionId)
    }
  }

  private sendSubscribeRealtime(sessionId: string) {
    this.send({ type: 'subscribe', channel: 'realtime', session_id: sessionId })
  }

  private sendSubscribeAppEvents() {
    const token = this.appEvents?.tokenProvider()
    if (!token) return
    this.send({ type: 'subscribe', channel: 'app_events', token })
  }

  private send(request: GatewayRequest): boolean {
    if (!this.socket || this.socket.readyState !== WebSocket.OPEN) return false
    this.socket.send(JSON.stringify(request))
    return true
  }

  private handleMessage(payload: string) {
    let data: unknown
    try {
      data = JSON.parse(payload)
    } catch {
      return
    }
    const envelope = unwrapEnvelope(data)
    if (!envelope) return

    const payloadObj = isRecord(envelope.payload) ? envelope.payload : null
    const meta = extractMeta(envelope, payloadObj)
    if (!this.acceptSeq(meta.seq)) return

    if (envelope.type === 'pong') {
      return
    }
    if (envelope.type === 'error') {
      const message =
        (payloadObj && typeof payloadObj.message === 'string' ? payloadObj.message : null) ??
        'WebSocket error'
      const channel = payloadObj && typeof payloadObj.channel === 'string' ? payloadObj.channel : null
      const sessionId =
        payloadObj && typeof payloadObj.session_id === 'string' ? payloadObj.session_id : null
      if (channel === 'app_events') {
        this.appEvents?.handlers.onError?.(message)
        return
      }
      if (sessionId && this.realtimeSubs.get(sessionId)) {
        this.realtimeSubs.get(sessionId)?.onError(message)
        return
      }
      this.emitError(message)
      return
    }

    if (envelope.type === 'delta' && payloadObj) {
      if (typeof payloadObj.session_id === 'string' && payloadObj.delta) {
        const handlers = this.realtimeSubs.get(payloadObj.session_id)
        handlers?.onDelta(payloadObj.delta as RealtimeDelta)
      }
      return
    }

    if (envelope.type === 'snapshot' && payloadObj) {
      if (typeof payloadObj.session_id === 'string' && payloadObj.snapshot) {
        const handlers = this.realtimeSubs.get(payloadObj.session_id)
        handlers?.onSnapshot(payloadObj.snapshot as RealtimeSnapshot)
      }
      return
    }

    if (envelope.type === 'bar' && payloadObj) {
    //  console.log('[WsGateway] Received bar event', payloadObj.session_id, 'realtimeSubs keys:', Array.from(this.realtimeSubs.keys()))
      if (
        typeof payloadObj.session_id === 'string' &&
        payloadObj.bar &&
        typeof payloadObj.is_new_bar === 'boolean' &&
        typeof payloadObj.is_confirmed === 'boolean'
      ) {
        const handlers = this.realtimeSubs.get(payloadObj.session_id)
      //  console.log('[WsGateway] handlers found:', !!handlers, 'onBar:', !!handlers?.onBar)
        const update: RealtimeBarUpdate = {
          bar: payloadObj.bar as BarData,
          is_new_bar: payloadObj.is_new_bar,
          is_confirmed: payloadObj.is_confirmed,
          confirmed_bar: (payloadObj.confirmed_bar as BarData | null | undefined) ?? null,
        }
        handlers?.onBar?.(update)
      }
      return
    }

    if (envelope.type === 'optimizer_update' && payloadObj && typeof payloadObj.run_id === 'string') {
      const event: OptimizerUpdateEvent = {
        ...(payloadObj as Omit<OptimizerUpdateEvent, 'type'>),
        type: 'optimizer_update',
        ...meta,
      }
      this.appEvents?.handlers.onEvent(event)
      return
    }

    if (envelope.type === 'bot_update' && payloadObj && typeof payloadObj.bot_id === 'string') {
      const event: BotUpdateEvent = {
        ...(payloadObj as Omit<BotUpdateEvent, 'type'>),
        type: 'bot_update',
        ...meta,
      }
      this.appEvents?.handlers.onEvent(event)
    }
  }

  private acceptSeq(seq?: number): boolean {
    if (typeof seq !== 'number' || !Number.isFinite(seq)) return true
    if (this.lastSeq !== null && seq <= this.lastSeq) return false
    this.lastSeq = seq
    return true
  }

  private emitError(message: string) {
    for (const handlers of this.realtimeSubs.values()) {
      handlers.onError(message)
    }
    this.appEvents?.handlers.onError?.(message)
  }
}

export const gatewaySocket = new WsGatewaySocketClient()
