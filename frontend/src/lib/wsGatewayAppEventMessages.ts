import type { AppEventsHandlers } from './appEventsSocket'
import {
  buildBotUpdateEvent,
  buildBacktestProgressEvent,
  buildNotificationCreatedEvent,
  buildOptimizerUpdateEvent,
  buildScriptCompileUpdateEvent,
  buildTradingViewCollectorUpdateEvent,
  buildTradingViewIgnoredAttemptUpsertedEvent,
  buildTradingViewImportUpsertedEvent,
} from './wsGatewayEvents'
import type { extractMeta } from './wsGatewayProtocol'

type GatewayMeta = ReturnType<typeof extractMeta>

export const handleAppEventGatewayMessage = ({
  appEvents,
  meta,
  payloadObj,
  type,
}: {
  appEvents: { handlers: AppEventsHandlers } | null
  meta: GatewayMeta
  payloadObj: Record<string, unknown> | null
  type: string
}) => {
  if (type === 'optimizer_update' && payloadObj && typeof payloadObj.run_id === 'string') {
    appEvents?.handlers.onEvent(buildOptimizerUpdateEvent(payloadObj, meta))
    return true
  }

  if (type === 'backtest_progress' && payloadObj && typeof payloadObj.run_id === 'string') {
    appEvents?.handlers.onEvent(buildBacktestProgressEvent(payloadObj, meta))
    return true
  }

  if (type === 'script_compile_update' && payloadObj && typeof payloadObj.script_id === 'string') {
    appEvents?.handlers.onEvent(buildScriptCompileUpdateEvent(payloadObj, meta))
    return true
  }

  if (type === 'bot_update' && payloadObj && typeof payloadObj.bot_id === 'string') {
    appEvents?.handlers.onEvent(buildBotUpdateEvent(payloadObj, meta))
    return true
  }

  if (
    type === 'notification_created' &&
    payloadObj &&
    typeof payloadObj.notification === 'object' &&
    payloadObj.notification !== null
  ) {
    appEvents?.handlers.onEvent(buildNotificationCreatedEvent(payloadObj, meta))
    return true
  }

  if (
    type === 'tradingview_collector_update' &&
    payloadObj &&
    typeof payloadObj.snapshot === 'object' &&
    payloadObj.snapshot !== null
  ) {
    appEvents?.handlers.onEvent(buildTradingViewCollectorUpdateEvent(payloadObj, meta))
    return true
  }

  if (
    type === 'tradingview_import_upserted' &&
    payloadObj &&
    typeof payloadObj.item === 'object' &&
    payloadObj.item !== null
  ) {
    appEvents?.handlers.onEvent(buildTradingViewImportUpsertedEvent(payloadObj, meta))
    return true
  }

  if (
    type === 'tradingview_ignored_attempt_upserted' &&
    payloadObj &&
    typeof payloadObj.item === 'object' &&
    payloadObj.item !== null
  ) {
    appEvents?.handlers.onEvent(buildTradingViewIgnoredAttemptUpsertedEvent(payloadObj, meta))
    return true
  }

  return false
}
