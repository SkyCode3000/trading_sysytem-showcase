import { API_BASE_URL } from './api'
import type {
  GridResult,
  TradingViewCollectorSnapshot,
  TradingViewIgnoredAttemptUpsertEvent,
  TradingViewImportUpsertEvent,
  TradingViewRunSnapshot,
  UserNotification,
} from './api'

export type OptimizerUpdateEvent = {
  type: 'optimizer_update'
  run_id: string
  trigger_source?: string | null
  schedule_id?: string | null
  status: string
  stage?: string | null
  stage_progress?: number | null
  stage_current?: number | null
  stage_total?: number | null
  message?: string | null
  processed_configs?: number | null
  total_configs?: number | null
  progress?: number | null
  execution_time_ms?: number | null
  queued_at?: number | null
  started_at?: number | null
  finished_at?: number | null
  error?: string | null
  partial_results?: GridResult[] | null
  seq?: number
  server_time?: number
}

export type BacktestProgressEvent = {
  type: 'backtest_progress'
  client_run_id?: string | null
  run_id: string
  status: string
  stage: string
  stage_progress?: number | null
  processed_bars?: number | null
  total_bars?: number | null
  progress?: number | null
  message?: string | null
  updated_at?: number | null
  seq?: number
  server_time?: number
}

export type ScriptCompileUpdateEvent = {
  type: 'script_compile_update'
  script_id: string
  script_name: string
  version: number
  job_id: string
  status: string
  stage: string
  progress?: number | null
  message?: string | null
  ir_id?: string | null
  cuda_ready: boolean
  cuda_fast_ready: boolean
  cuda_supported?: boolean | null
  cuda_reason?: string | null
  cuda_fast_reason?: string | null
  error?: string | null
  created_at: number
  updated_at: number
  started_at?: number | null
  finished_at?: number | null
  artifacts: {
    id: string
    label: string
    kind: string
    file_name: string
    download_url: string
    size_bytes: number
    kernel_flavor?: string | null
    entry_point?: string | null
    register_count?: number | null
    max_threads_per_block?: number | null
    variable_count?: number | null
    hist_depth?: number | null
    hist_slot_count?: number | null
    ta_state_doubles?: number | null
    metric_count?: number | null
  }[]
  seq?: number
  server_time?: number
}

export type BotUpdateEvent = {
  type: 'bot_update'
  bot_id: string
  status: string
  stats: Record<string, unknown> | null
  updated_at: number
  seq?: number
  server_time?: number
}

export type NotificationCreatedEvent = {
  type: 'notification_created'
  notification: UserNotification
  seq?: number
  server_time?: number
}

export type TradingViewCollectorUpdateEvent = {
  type: 'tradingview_collector_update'
  snapshot: TradingViewCollectorSnapshot
  seq?: number
  server_time?: number
}

export type TradingViewRunUpdateEvent = {
  type: 'tradingview_run_update'
  snapshot: TradingViewRunSnapshot
  seq?: number
  server_time?: number
}

export type TradingViewImportUpsertedEvent = {
  type: 'tradingview_import_upserted'
  item: TradingViewImportUpsertEvent['item']
  queued_compile: boolean
  outcome: TradingViewImportUpsertEvent['outcome']
  seq?: number
  server_time?: number
}

export type TradingViewIgnoredAttemptUpsertedEvent = {
  type: 'tradingview_ignored_attempt_upserted'
  item: TradingViewIgnoredAttemptUpsertEvent['item']
  seq?: number
  server_time?: number
}

export type AppEvent =
  | ScriptCompileUpdateEvent
  | OptimizerUpdateEvent
  | BacktestProgressEvent
  | BotUpdateEvent
  | NotificationCreatedEvent
  | TradingViewCollectorUpdateEvent
  | TradingViewRunUpdateEvent
  | TradingViewImportUpsertedEvent
  | TradingViewIgnoredAttemptUpsertedEvent

export type AppEventsHandlers = {
  onEvent: (event: AppEvent) => void
  onError?: (message: string) => void
  onOpen?: () => void
  onClose?: () => void
}

const buildWsUrl = (path: string): string => {
  const base = new URL(API_BASE_URL)
  base.protocol = base.protocol === 'https:' ? 'wss:' : 'ws:'
  return new URL(path, base).toString()
}

type AppEventsEnvelope = {
  type: string
  payload?: unknown
  seq?: number
  server_time?: number
  request_id?: string
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

const unwrapEnvelope = (data: unknown): AppEventsEnvelope | null => {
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

const parseEvent = (payload: string): AppEvent | null => {
  try {
    const data = JSON.parse(payload)
    const envelope = unwrapEnvelope(data)
    if (!envelope) return null
    const payloadValue = envelope.payload
    const payloadObj = isRecord(payloadValue) ? payloadValue : null
    const meta = {
      seq:
        envelope.seq ??
        (payloadObj && typeof payloadObj.seq === 'number' ? payloadObj.seq : undefined),
      server_time:
        envelope.server_time ??
        (payloadObj && typeof payloadObj.server_time === 'number' ? payloadObj.server_time : undefined),
    }
    if (envelope.type === 'optimizer_update' && payloadObj && typeof payloadObj.run_id === 'string') {
      return {
        ...(payloadObj as Omit<OptimizerUpdateEvent, 'type'>),
        type: 'optimizer_update',
        ...meta,
      }
    }
    if (envelope.type === 'backtest_progress' && payloadObj && typeof payloadObj.run_id === 'string') {
      return {
        ...(payloadObj as Omit<BacktestProgressEvent, 'type'>),
        type: 'backtest_progress',
        ...meta,
      }
    }
    if (envelope.type === 'script_compile_update' && payloadObj && typeof payloadObj.script_id === 'string') {
      return {
        ...(payloadObj as Omit<ScriptCompileUpdateEvent, 'type'>),
        type: 'script_compile_update',
        ...meta,
      }
    }
    if (envelope.type === 'bot_update' && payloadObj && typeof payloadObj.bot_id === 'string') {
      return {
        ...(payloadObj as Omit<BotUpdateEvent, 'type'>),
        type: 'bot_update',
        ...meta,
      }
    }
    if (
      envelope.type === 'notification_created' &&
      payloadObj &&
      typeof payloadObj.notification === 'object' &&
      payloadObj.notification !== null
    ) {
      return {
        type: 'notification_created',
        notification: payloadObj.notification as UserNotification,
        ...meta,
      }
    }
    if (
      envelope.type === 'tradingview_collector_update' &&
      payloadObj &&
      typeof payloadObj.snapshot === 'object' &&
      payloadObj.snapshot !== null
    ) {
      return {
        type: 'tradingview_collector_update',
        snapshot: payloadObj.snapshot as TradingViewCollectorSnapshot,
        ...meta,
      }
    }
    if (
      envelope.type === 'tradingview_run_update' &&
      payloadObj &&
      typeof payloadObj.snapshot === 'object' &&
      payloadObj.snapshot !== null
    ) {
      return {
        type: 'tradingview_run_update',
        snapshot: payloadObj.snapshot as TradingViewRunSnapshot,
        ...meta,
      }
    }
    if (
      envelope.type === 'tradingview_import_upserted' &&
      payloadObj &&
      typeof payloadObj.item === 'object' &&
      payloadObj.item !== null
    ) {
      return {
        type: 'tradingview_import_upserted',
        item: payloadObj.item as TradingViewImportUpsertEvent['item'],
        queued_compile: Boolean(payloadObj.queued_compile),
        outcome:
          typeof payloadObj.outcome === 'string'
            ? (payloadObj.outcome as TradingViewImportUpsertEvent['outcome'])
            : 'updated',
        ...meta,
      }
    }
    if (
      envelope.type === 'tradingview_ignored_attempt_upserted' &&
      payloadObj &&
      typeof payloadObj.item === 'object' &&
      payloadObj.item !== null
    ) {
      return {
        type: 'tradingview_ignored_attempt_upserted',
        item: payloadObj.item as TradingViewIgnoredAttemptUpsertEvent['item'],
        ...meta,
      }
    }
    return null
  } catch {
    return null
  }
}

export class AppEventsSocketClient {
  private socket: WebSocket | null = null
  private handlers: AppEventsHandlers | null = null
  private reconnectAttempts = 0
  private reconnectTimer: number | null = null
  private shouldReconnect = false
  private tokenProvider: (() => string | null) | null = null
  private lastSeq: number | null = null

  connect(tokenProvider: () => string | null, handlers: AppEventsHandlers) {
    this.tokenProvider = tokenProvider
    this.handlers = handlers
    this.shouldReconnect = true
    this.lastSeq = null
    this.open()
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
    this.handlers = null
    this.tokenProvider = null
    this.lastSeq = null
  }

  private open() {
    if (!this.tokenProvider || !this.handlers) return
    const token = this.tokenProvider()
    if (!token) return
    const wsUrl = buildWsUrl(`/v1/events/stream?token=${encodeURIComponent(token)}`)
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
      const parsed = parseEvent(event.data)
      if (!parsed) return
      if (!this.acceptSeq(parsed.seq)) return
      this.handlers?.onEvent(parsed)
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
      this.handlers?.onError?.('Events socket error')
    }
  }

  private acceptSeq(seq?: number): boolean {
    if (typeof seq !== 'number' || !Number.isFinite(seq)) return true
    if (this.lastSeq !== null && seq <= this.lastSeq) return false
    this.lastSeq = seq
    return true
  }
}
