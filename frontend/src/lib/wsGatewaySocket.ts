import type { BarData, RealtimeDelta, RealtimeSnapshot } from './api'
import { API_BASE_URL } from './api'
import type {
  AppEventsHandlers,
  BotUpdateEvent,
  NotificationCreatedEvent,
  OptimizerUpdateEvent,
  StrategyCompileUpdateEvent,
  TradingViewCollectorUpdateEvent,
  TradingViewIgnoredAttemptUpsertedEvent,
  TradingViewImportUpsertedEvent,
} from './appEventsSocket'
import type { RealtimeBarUpdate, RealtimeSocketHandlers } from './realtimeSocket'
import type { SystemMonitorSample, SystemMonitorSnapshot } from './systemMonitor'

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
  | { type: 'subscribe'; channel: 'system_monitor'; token: string }
  | { type: 'unsubscribe'; channel: 'system_monitor' }
  | { type: 'ai_chat'; token: string; request_id: string; payload: unknown }
  | { type: 'cancel_ai_chat'; request_id: string }
  | { type: 'ping' }

export type AiChatStreamHandlers = {
  onChunk: (delta: string) => void
  onToolCalls?: (toolCalls: unknown) => void
  onToolResult?: (toolCallId: string, toolName: string, content: string, images: unknown[], tables: unknown[]) => void
  onDone: () => void
  onError: (message: string) => void
}

type RealtimeHandlers = RealtimeSocketHandlers

type AppHandlers = AppEventsHandlers

export type SystemMonitorHandlers = {
  onSnapshot: (snapshot: SystemMonitorSnapshot) => void
  onUpdate: (sample: SystemMonitorSample) => void
  onError?: (message: string) => void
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

const AI_REQUEST_TIMEOUT_MS = 180_000

type PendingAiRequest = { type: 'ai_chat'; token: string; request_id: string; payload: unknown }

export class WsGatewaySocketClient {
  private socket: WebSocket | null = null
  private realtimeSubs = new Map<string, RealtimeHandlers>()
  private appEvents: { tokenProvider: () => string | null; handlers: AppHandlers } | null = null
  private systemMonitor: { tokenProvider: () => string | null; handlers: SystemMonitorHandlers } | null = null
  private aiRequests = new Map<string, AiChatStreamHandlers>()
  private aiRequestTimers = new Map<string, number>()
  private pendingAiRequests: PendingAiRequest[] = []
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

  sendAiChat(
    tokenProvider: () => string | null,
    payload: unknown,
    handlers: AiChatStreamHandlers,
  ): string {
    const requestId = `ai-${Date.now()}-${Math.random().toString(36).slice(2)}`
    const token = tokenProvider() ?? ''
    this.aiRequests.set(requestId, handlers)
    this.shouldReconnect = true
    this.ensureOpen()
    const msg: PendingAiRequest = { type: 'ai_chat', token, request_id: requestId, payload }
    if (!this.send(msg)) {
      this.pendingAiRequests.push(msg)
    }
    const timer = window.setTimeout(() => {
      if (this.aiRequests.has(requestId)) {
        this.aiRequests.get(requestId)?.onError('Request timed out. Please try again.')
        this.clearAiRequest(requestId)
      }
    }, AI_REQUEST_TIMEOUT_MS)
    this.aiRequestTimers.set(requestId, timer)
    return requestId
  }

  cancelAiChat(requestId: string) {
    this.clearAiRequest(requestId)
    this.send({ type: 'cancel_ai_chat', request_id: requestId })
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

  subscribeSystemMonitor(tokenProvider: () => string | null, handlers: SystemMonitorHandlers) {
    this.systemMonitor = { tokenProvider, handlers }
    this.shouldReconnect = true
    this.ensureOpen()
    this.sendSubscribeSystemMonitor()
  }

  unsubscribeSystemMonitor() {
    this.systemMonitor = null
    this.send({ type: 'unsubscribe', channel: 'system_monitor' })
    this.maybeClose()
  }

  isOpen(): boolean {
    return this.socket?.readyState === WebSocket.OPEN
  }

  ping(): boolean {
    return this.send({ type: 'ping' })
  }

  private clearAiTimer(requestId: string) {
    const timer = this.aiRequestTimers.get(requestId)
    if (timer !== undefined) {
      window.clearTimeout(timer)
      this.aiRequestTimers.delete(requestId)
    }
  }

  private clearAiRequest(requestId: string) {
    this.clearAiTimer(requestId)
    this.aiRequests.delete(requestId)
    this.pendingAiRequests = this.pendingAiRequests.filter((req) => req.request_id !== requestId)
  }

  private failAllAiRequests(message: string) {
    for (const [requestId, handlers] of this.aiRequests) {
      handlers.onError(message)
      this.clearAiTimer(requestId)
    }
    this.aiRequests.clear()
    this.pendingAiRequests = []
  }

  private hasSubscriptions(): boolean {
    return this.realtimeSubs.size > 0 || this.appEvents !== null || this.systemMonitor !== null
  }

  private hasActivity(): boolean {
    return this.hasSubscriptions() || this.aiRequests.size > 0
  }

  private ensureOpen() {
    if (this.socket && this.socket.readyState === WebSocket.OPEN) return
    if (this.socket && this.socket.readyState === WebSocket.CONNECTING) return
    this.open()
  }

  private maybeClose() {
    if (this.hasActivity()) return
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
    if (!this.hasActivity()) return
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
      this.systemMonitor?.handlers.onOpen?.()
      this.resubscribe()
    }

    socket.onmessage = (event) => {
      if (this.socket !== socket) return
      try {
        const parsed = JSON.parse(event.data)
        if (parsed.type.startsWith('ai_') || parsed.type === 'error') {
          const rid = parsed.payload?.request_id ?? parsed.request_id ?? '?'
          console.log(`[WsGateway] RAW incoming: ${parsed.type} req=${rid}`, 'activeReqs:', [...this.aiRequests.keys()])
        }
      } catch {
        // ignore malformed debug payloads
      }
      this.handleMessage(event.data)
    }

    socket.onclose = () => {
      if (this.socket !== socket) return
      this.socket = null
      for (const handlers of this.realtimeSubs.values()) {
        handlers.onClose?.()
      }
      this.appEvents?.handlers.onClose?.()
      this.systemMonitor?.handlers.onClose?.()

      if (this.aiRequests.size > 0) {
        this.failAllAiRequests('Connection lost')
      }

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
    if (this.systemMonitor) {
      this.sendSubscribeSystemMonitor()
    }
    for (const sessionId of this.realtimeSubs.keys()) {
      this.sendSubscribeRealtime(sessionId)
    }
    const pending = this.pendingAiRequests.splice(0)
    for (const req of pending) {
      this.send(req)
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

  private sendSubscribeSystemMonitor() {
    const token = this.systemMonitor?.tokenProvider()
    if (!token) return
    this.send({ type: 'subscribe', channel: 'system_monitor', token })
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

    if (envelope.type.startsWith('ai_')) {
      console.log('[WsGateway] ai msg:', envelope.type, 'aiRequests:', [...this.aiRequests.keys()])
    }

    const payloadObj = isRecord(envelope.payload) ? envelope.payload : null
    const meta = extractMeta(envelope, payloadObj)
    if (!this.acceptSeq(meta.seq)) {
      console.log('[WsGateway] seq rejected:', meta.seq, 'lastSeq:', this.lastSeq)
      return
    }

    if (envelope.type === 'pong') {
      return
    }

    if (envelope.type === 'ai_chunk' && payloadObj) {
      const reqId = typeof payloadObj.request_id === 'string' ? payloadObj.request_id : null
      const delta = typeof payloadObj.delta === 'string' ? payloadObj.delta : ''
      if (reqId) this.aiRequests.get(reqId)?.onChunk(delta)
      return
    }

    if (envelope.type === 'ai_tool_calls' && payloadObj) {
      const reqId = typeof payloadObj.request_id === 'string' ? payloadObj.request_id : null
      if (reqId) this.aiRequests.get(reqId)?.onToolCalls?.(payloadObj)
      return
    }

    if (envelope.type === 'ai_tool_result' && payloadObj) {
      const reqId = typeof payloadObj.request_id === 'string' ? payloadObj.request_id : null
      if (reqId) {
        const toolCallId = typeof payloadObj.tool_call_id === 'string' ? payloadObj.tool_call_id : ''
        const toolName = typeof payloadObj.tool_name === 'string' ? payloadObj.tool_name : ''
        const content = typeof payloadObj.content === 'string' ? payloadObj.content : ''
        const images = Array.isArray(payloadObj.images) ? payloadObj.images : []
        const tables = Array.isArray(payloadObj.tables) ? payloadObj.tables : []
        this.aiRequests.get(reqId)?.onToolResult?.(toolCallId, toolName, content, images, tables)
      }
      return
    }

    if (envelope.type === 'ai_done' && payloadObj) {
      const reqId = typeof payloadObj.request_id === 'string' ? payloadObj.request_id : null
      if (reqId) {
        this.aiRequests.get(reqId)?.onDone()
        this.clearAiRequest(reqId)
      }
      return
    }

    if (envelope.type === 'ai_error' && payloadObj) {
      const reqId = typeof payloadObj.request_id === 'string' ? payloadObj.request_id : null
      const msg = typeof payloadObj.message === 'string' ? payloadObj.message : 'AI error'
      if (reqId) {
        this.aiRequests.get(reqId)?.onError(msg)
        this.clearAiRequest(reqId)
      }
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
      if (channel === 'system_monitor') {
        this.systemMonitor?.handlers.onError?.(message)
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
      if (
        typeof payloadObj.session_id === 'string' &&
        payloadObj.bar &&
        typeof payloadObj.is_new_bar === 'boolean' &&
        typeof payloadObj.is_confirmed === 'boolean'
      ) {
        const handlers = this.realtimeSubs.get(payloadObj.session_id)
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

    if (envelope.type === 'strategy_compile_update' && payloadObj && typeof payloadObj.strategy_id === 'string') {
      const event: StrategyCompileUpdateEvent = {
        ...(payloadObj as Omit<StrategyCompileUpdateEvent, 'type'>),
        type: 'strategy_compile_update',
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
      return
    }

    if (
      envelope.type === 'notification_created' &&
      payloadObj &&
      typeof payloadObj.notification === 'object' &&
      payloadObj.notification !== null
    ) {
      const event: NotificationCreatedEvent = {
        type: 'notification_created',
        notification: payloadObj.notification as NotificationCreatedEvent['notification'],
        ...meta,
      }
      this.appEvents?.handlers.onEvent(event)
      return
    }

    if (
      envelope.type === 'tradingview_collector_update' &&
      payloadObj &&
      typeof payloadObj.snapshot === 'object' &&
      payloadObj.snapshot !== null
    ) {
      const event: TradingViewCollectorUpdateEvent = {
        type: 'tradingview_collector_update',
        snapshot: payloadObj.snapshot as TradingViewCollectorUpdateEvent['snapshot'],
        ...meta,
      }
      this.appEvents?.handlers.onEvent(event)
      return
    }

    if (
      envelope.type === 'tradingview_import_upserted' &&
      payloadObj &&
      typeof payloadObj.item === 'object' &&
      payloadObj.item !== null
    ) {
      const event: TradingViewImportUpsertedEvent = {
        type: 'tradingview_import_upserted',
        item: payloadObj.item as TradingViewImportUpsertedEvent['item'],
        queued_compile: Boolean(payloadObj.queued_compile),
        outcome:
          typeof payloadObj.outcome === 'string'
            ? payloadObj.outcome
            : 'updated',
        ...meta,
      }
      this.appEvents?.handlers.onEvent(event)
      return
    }

    if (
      envelope.type === 'tradingview_ignored_attempt_upserted' &&
      payloadObj &&
      typeof payloadObj.item === 'object' &&
      payloadObj.item !== null
    ) {
      const event: TradingViewIgnoredAttemptUpsertedEvent = {
        type: 'tradingview_ignored_attempt_upserted',
        item: payloadObj.item as TradingViewIgnoredAttemptUpsertedEvent['item'],
        ...meta,
      }
      this.appEvents?.handlers.onEvent(event)
      return
    }

    if (envelope.type === 'system_monitor_snapshot' && payloadObj && payloadObj.snapshot) {
      this.systemMonitor?.handlers.onSnapshot(payloadObj.snapshot as SystemMonitorSnapshot)
      return
    }

    if (envelope.type === 'system_monitor_update' && payloadObj && payloadObj.sample) {
      this.systemMonitor?.handlers.onUpdate(payloadObj.sample as SystemMonitorSample)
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
    this.systemMonitor?.handlers.onError?.(message)
  }
}

export const gatewaySocket = new WsGatewaySocketClient()
