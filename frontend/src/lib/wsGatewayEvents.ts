import type {
  BotUpdateEvent,
  NotificationCreatedEvent,
  OptimizerUpdateEvent,
  StrategyCompileUpdateEvent,
  TradingViewCollectorUpdateEvent,
  TradingViewIgnoredAttemptUpsertedEvent,
  TradingViewImportUpsertedEvent,
} from './appEventsSocket'

type GatewayEventMeta = {
  seq?: number
  server_time?: number
}

export const buildOptimizerUpdateEvent = (
  payload: Record<string, unknown>,
  meta: GatewayEventMeta
): OptimizerUpdateEvent => ({
  ...(payload as Omit<OptimizerUpdateEvent, 'type'>),
  type: 'optimizer_update',
  ...meta,
})

export const buildStrategyCompileUpdateEvent = (
  payload: Record<string, unknown>,
  meta: GatewayEventMeta
): StrategyCompileUpdateEvent => ({
  ...(payload as Omit<StrategyCompileUpdateEvent, 'type'>),
  type: 'strategy_compile_update',
  ...meta,
})

export const buildBotUpdateEvent = (
  payload: Record<string, unknown>,
  meta: GatewayEventMeta
): BotUpdateEvent => ({
  ...(payload as Omit<BotUpdateEvent, 'type'>),
  type: 'bot_update',
  ...meta,
})

export const buildNotificationCreatedEvent = (
  payload: Record<string, unknown>,
  meta: GatewayEventMeta
): NotificationCreatedEvent => ({
  type: 'notification_created',
  notification: payload.notification as NotificationCreatedEvent['notification'],
  ...meta,
})

export const buildTradingViewCollectorUpdateEvent = (
  payload: Record<string, unknown>,
  meta: GatewayEventMeta
): TradingViewCollectorUpdateEvent => ({
  type: 'tradingview_collector_update',
  snapshot: payload.snapshot as TradingViewCollectorUpdateEvent['snapshot'],
  ...meta,
})

export const buildTradingViewImportUpsertedEvent = (
  payload: Record<string, unknown>,
  meta: GatewayEventMeta
): TradingViewImportUpsertedEvent => ({
  type: 'tradingview_import_upserted',
  item: payload.item as TradingViewImportUpsertedEvent['item'],
  queued_compile: Boolean(payload.queued_compile),
  outcome:
    typeof payload.outcome === 'string'
      ? payload.outcome
      : 'updated',
  ...meta,
})

export const buildTradingViewIgnoredAttemptUpsertedEvent = (
  payload: Record<string, unknown>,
  meta: GatewayEventMeta
): TradingViewIgnoredAttemptUpsertedEvent => ({
  type: 'tradingview_ignored_attempt_upserted',
  item: payload.item as TradingViewIgnoredAttemptUpsertedEvent['item'],
  ...meta,
})
