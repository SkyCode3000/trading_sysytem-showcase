import type {
  AppEventsHandlers,
} from './appEventsSocket'
import type { RealtimeSocketHandlers } from './realtimeSocket'
import type { SystemMonitorSample, SystemMonitorSnapshot } from './systemMonitor'
import { handleAiGatewayMessage, type AiChatStreamHandlers } from './wsGatewayAiMessages'
import { handleAppEventGatewayMessage } from './wsGatewayAppEventMessages'
import { handleGatewayErrorMessage } from './wsGatewayChannelErrors'
import { isWsGatewayDebugEnabled, logWsGatewayDebug } from './wsGatewayDebug'
import type {
  ServerLogEntry,
  ServerLogSnapshot,
  SqlQueryEntry,
  SqlQuerySnapshot,
} from './observability'
import { handleObservabilityGatewayMessage } from './wsGatewayObservabilityMessages'
import { handleRealtimeGatewayMessage } from './wsGatewayRealtimeMessages'
import { handleSystemMonitorGatewayMessage } from './wsGatewaySystemMonitorMessages'
import {
  AI_REQUEST_TIMEOUT_MS,
  buildWsUrl,
  extractMeta,
  isRecord,
  unwrapEnvelope,
  type GatewayRequest,
  type PendingAiRequest,
} from './wsGatewayProtocol'

type RealtimeHandlers = RealtimeSocketHandlers

type AppHandlers = AppEventsHandlers

export type SystemMonitorHandlers = {
  onSnapshot: (snapshot: SystemMonitorSnapshot) => void
  onUpdate: (sample: SystemMonitorSample) => void
  onError?: (message: string) => void
  onOpen?: () => void
  onClose?: () => void
}

export type ServerLogsHandlers = {
  onSnapshot: (snapshot: ServerLogSnapshot) => void
  onEntry: (entry: ServerLogEntry) => void
  onError?: (message: string) => void
  onOpen?: () => void
  onClose?: () => void
}

export type SqlQueriesHandlers = {
  onSnapshot: (snapshot: SqlQuerySnapshot) => void
  onEntry: (entry: SqlQueryEntry) => void
  onError?: (message: string) => void
  onOpen?: () => void
  onClose?: () => void
}

export class WsGatewaySocketClient {
  private socket: WebSocket | null = null
  private realtimeSubs = new Map<string, RealtimeHandlers>()
  private appEvents: { tokenProvider: () => string | null; handlers: AppHandlers } | null = null
  private systemMonitor: { tokenProvider: () => string | null; handlers: SystemMonitorHandlers } | null = null
  private serverLogs: { tokenProvider: () => string | null; handlers: ServerLogsHandlers } | null = null
  private sqlQueries: { tokenProvider: () => string | null; handlers: SqlQueriesHandlers } | null = null
  private aiRequests = new Map<string, AiChatStreamHandlers>()
  private aiRequestTimers = new Map<string, number>()
  private pendingAiRequests: PendingAiRequest[] = []
  private reconnectAttempts = 0
  private reconnectTimer: number | null = null
  private shouldReconnect = false
  private lastSeq: number | null = null

  subscribeRealtime(sessionId: string, handlers: RealtimeHandlers) {
    if (!sessionId) return
    logWsGatewayDebug(
      '[WsGateway] subscribeRealtime called',
      sessionId,
      'socket state:',
      this.socket?.readyState
    )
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

  subscribeServerLogs(tokenProvider: () => string | null, handlers: ServerLogsHandlers) {
    this.serverLogs = { tokenProvider, handlers }
    this.shouldReconnect = true
    this.ensureOpen()
    this.sendSubscribeServerLogs()
  }

  unsubscribeServerLogs() {
    this.serverLogs = null
    this.send({ type: 'unsubscribe', channel: 'server_logs' })
    this.maybeClose()
  }

  subscribeSqlQueries(tokenProvider: () => string | null, handlers: SqlQueriesHandlers) {
    this.sqlQueries = { tokenProvider, handlers }
    this.shouldReconnect = true
    this.ensureOpen()
    this.sendSubscribeSqlQueries()
  }

  unsubscribeSqlQueries() {
    this.sqlQueries = null
    this.send({ type: 'unsubscribe', channel: 'sql_queries' })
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
    return (
      this.realtimeSubs.size > 0 ||
      this.appEvents !== null ||
      this.systemMonitor !== null ||
      this.serverLogs !== null ||
      this.sqlQueries !== null
    )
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
      logWsGatewayDebug('[WsGateway] Socket opened, realtimeSubs:', Array.from(this.realtimeSubs.keys()))
      this.reconnectAttempts = 0
      this.lastSeq = null
      for (const handlers of this.realtimeSubs.values()) {
        handlers.onOpen?.()
      }
      this.appEvents?.handlers.onOpen?.()
      this.systemMonitor?.handlers.onOpen?.()
      this.serverLogs?.handlers.onOpen?.()
      this.sqlQueries?.handlers.onOpen?.()
      this.resubscribe()
    }

    socket.onmessage = (event) => {
      if (this.socket !== socket) return
      if (isWsGatewayDebugEnabled()) {
        try {
          const parsed = JSON.parse(event.data)
          if (parsed.type.startsWith('ai_') || parsed.type === 'error') {
            const rid = parsed.payload?.request_id ?? parsed.request_id ?? '?'
            logWsGatewayDebug(
              `[WsGateway] RAW incoming: ${parsed.type} req=${rid}`,
              'activeReqs:',
              [...this.aiRequests.keys()]
            )
          }
        } catch {
          // ignore malformed debug payloads
        }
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
      this.serverLogs?.handlers.onClose?.()
      this.sqlQueries?.handlers.onClose?.()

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
    if (this.serverLogs) {
      this.sendSubscribeServerLogs()
    }
    if (this.sqlQueries) {
      this.sendSubscribeSqlQueries()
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

  private sendSubscribeServerLogs() {
    const token = this.serverLogs?.tokenProvider()
    if (!token) return
    this.send({ type: 'subscribe', channel: 'server_logs', token })
  }

  private sendSubscribeSqlQueries() {
    const token = this.sqlQueries?.tokenProvider()
    if (!token) return
    this.send({ type: 'subscribe', channel: 'sql_queries', token })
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
      logWsGatewayDebug('[WsGateway] ai msg:', envelope.type, 'aiRequests:', [...this.aiRequests.keys()])
    }

    const payloadObj = isRecord(envelope.payload) ? envelope.payload : null
    const meta = extractMeta(envelope, payloadObj)
    if (!this.acceptSeq(meta.seq)) {
      logWsGatewayDebug('[WsGateway] seq rejected:', meta.seq, 'lastSeq:', this.lastSeq)
      return
    }

    if (envelope.type === 'pong') {
      return
    }

    if (
      handleAiGatewayMessage({
        type: envelope.type,
        payloadObj,
        aiRequests: this.aiRequests,
        clearAiRequest: (requestId) => this.clearAiRequest(requestId),
      })
    ) {
      return
    }

    if (
      handleGatewayErrorMessage({
        appEvents: this.appEvents,
        emitError: (message) => this.emitError(message),
        payloadObj,
        realtimeSubs: this.realtimeSubs,
        serverLogs: this.serverLogs,
        systemMonitor: this.systemMonitor,
        sqlQueries: this.sqlQueries,
        type: envelope.type,
      })
    ) {
      return
    }

    if (
      handleRealtimeGatewayMessage({
        payloadObj,
        realtimeSubs: this.realtimeSubs,
        type: envelope.type,
      })
    ) {
      return
    }

    if (
      handleAppEventGatewayMessage({
        appEvents: this.appEvents,
        meta,
        payloadObj,
        type: envelope.type,
      })
    ) {
      return
    }

    handleSystemMonitorGatewayMessage({
      payloadObj,
      systemMonitor: this.systemMonitor,
      type: envelope.type,
    })

    handleObservabilityGatewayMessage({
      payloadObj,
      serverLogs: this.serverLogs,
      sqlQueries: this.sqlQueries,
      type: envelope.type,
    })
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
    this.serverLogs?.handlers.onError?.(message)
    this.sqlQueries?.handlers.onError?.(message)
  }
}

export const gatewaySocket = new WsGatewaySocketClient()
