import type { StrategyControlSnapshot } from '../../../lib/api'
import type { OptimizerProgressLike } from './strategySmartProgress'
import {
  MARKET_FIT_MIN_HEALTH_SCORE,
  MARKET_FIT_MIN_MARKET_SLOTS,
  MARKET_FIT_STRONG_HEALTH_SCORE,
  type SmartRunDepth,
} from './strategySmartRunPlanning'

const ACTIVE_STATUSES = new Set(['pending', 'queued', 'running', 'canceling'])

export const isActiveOptimizerStatus = (status?: string | null) =>
  Boolean(status && ACTIVE_STATUSES.has(status))

export const activeOptimizerRunFromSnapshot = (
  snapshot: StrategyControlSnapshot,
): OptimizerProgressLike | null =>
  snapshot.latest_optimizer_run && isActiveOptimizerStatus(snapshot.latest_optimizer_run.status)
    ? snapshot.latest_optimizer_run
    : null

export const activeOptimizerRunIdFromSnapshot = (
  snapshot: StrategyControlSnapshot,
): string | null => activeOptimizerRunFromSnapshot(snapshot)?.id ?? null

export const marketFitFollowupDetail = (snapshot: StrategyControlSnapshot) =>
  [
    snapshot.decision.reason,
    snapshot.latest_optimizer_run?.request
      ? `${snapshot.latest_optimizer_run.request.symbols.join(', ')} / ${snapshot.latest_optimizer_run.request.timeframes.join(', ')}`
      : null,
  ].filter(Boolean).join(' / ')

export const needsMarketFitFollowup = (
  snapshot: StrategyControlSnapshot,
  depth: SmartRunDepth,
  marketFitAttempted: boolean,
) => {
  if (depth !== 'deep' || marketFitAttempted) return false
  if (activeOptimizerRunFromSnapshot(snapshot)) return false
  const health = snapshot.latest_health?.health_score
  const hasFiniteHealth = typeof health === 'number' && Number.isFinite(health)
  const request = snapshot.latest_optimizer_run?.request
  const marketSlots =
    request && request.symbols.length > 0 && request.timeframes.length > 0
      ? request.symbols.length * request.timeframes.length
      : 0
  const scopeIsStillCompact = marketSlots > 0 && marketSlots < MARKET_FIT_MIN_MARKET_SLOTS
  if (
    scopeIsStillCompact &&
    (!snapshot.passport.metrics.exact_verified ||
      !hasFiniteHealth ||
      health < MARKET_FIT_STRONG_HEALTH_SCORE)
  ) {
    return true
  }
  if (
    snapshot.decision.state === 'blocked' ||
    snapshot.decision.state === 'watchlist' ||
    snapshot.decision.state === 'needs_health_scan' ||
    snapshot.decision.state === 'needs_optimization'
  ) {
    return true
  }
  if (['verify_exact', 'rescan', 'optimize'].includes(snapshot.decision.action)) return true
  return hasFiniteHealth && health < MARKET_FIT_MIN_HEALTH_SCORE
}
