import type {
  StrategyCompileStatus,
  TradingViewIgnoredAttempt,
  TradingViewImportedStrategy,
} from '../../../lib/api'

export const mergeCompileStatusIntoImport = (
  item: TradingViewImportedStrategy,
  status: StrategyCompileStatus,
): TradingViewImportedStrategy => {
  if (item.strategy_id !== status.strategy_id) return item
  const failed = status.status === 'failed'
  return {
    ...item,
    engine_last_status: status.status,
    engine_last_stage: status.stage,
    engine_last_message: status.message ?? item.engine_last_message,
    engine_last_error: failed ? status.error ?? status.message ?? null : null,
    engine_last_failure_at: failed ? status.updated_at : null,
    engine_debug_required: failed,
  }
}

export const upsertImportedStrategy = (
  current: TradingViewImportedStrategy[],
  incoming: TradingViewImportedStrategy,
) => {
  const index = current.findIndex((item) => item.strategy_id === incoming.strategy_id)
  if (index === -1) {
    return [incoming, ...current]
  }
  const next = [...current]
  next[index] = incoming
  return next
}

export const upsertIgnoredAttempt = (
  current: TradingViewIgnoredAttempt[],
  incoming: TradingViewIgnoredAttempt,
) => {
  const index = current.findIndex((item) => item.external_id === incoming.external_id)
  if (index === -1) {
    return [incoming, ...current]
  }
  const next = [...current]
  next[index] = incoming
  return next
}

export const compareIgnoredAttempts = (
  left: TradingViewIgnoredAttempt,
  right: TradingViewIgnoredAttempt,
) => right.last_seen_at - left.last_seen_at
