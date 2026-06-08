import type { GridOptimizeRequest, StrategyControlSnapshot } from '../../../lib/api'
import type { SmartRunDepth } from './strategySmartRunPlanning'
import {
  optimizerRunDetail,
  optimizerRunLabel,
  optimizerRunMessage,
  smartRunProgressFromOptimizer,
  type OptimizerProgressLike,
} from './strategySmartProgress'
import type { SmartRunResult, SmartRunStage } from './strategySmartRunTypes'

type OptimizerPlanDetail = {
  gridDetails: string[]
  gridSource: 'ai' | 'local' | 'fixed'
  request: Pick<
    GridOptimizeRequest,
    'execution_mode' | 'param_overrides' | 'symbols' | 'timeframes'
  >
  totalConfigs: number
}

export const finalSmartRunMessage = (snapshot: StrategyControlSnapshot) => {
  if (snapshot.decision.action === 'create_bot') {
    return 'Strategy checked. Paper bot draft is ready to create.'
  }
  if (snapshot.decision.action === 'start_bot') {
    return 'Strategy checked. Existing bot is ready to start.'
  }
  if (snapshot.decision.state === 'blocked') {
    return snapshot.decision.reason
  }
  if (
    snapshot.latest_optimizer_run &&
    ['pending', 'queued', 'running', 'canceling'].includes(
      snapshot.latest_optimizer_run.status ?? '',
    )
  ) {
    return 'Smart scan is running. Passport will update as results arrive.'
  }
  return snapshot.decision.reason || 'Strategy check completed.'
}

export const needsScanFollowup = (snapshot: StrategyControlSnapshot) =>
  snapshot.decision.state === 'needs_optimization' ||
  snapshot.decision.state === 'needs_health_scan' ||
  snapshot.decision.action === 'enable_radar' ||
  snapshot.decision.action === 'optimize'

export const needsExactFollowup = (snapshot: StrategyControlSnapshot) =>
  snapshot.decision.action === 'verify_exact'

export const needsRescanFollowup = (snapshot: StrategyControlSnapshot) =>
  snapshot.decision.action === 'rescan'

export const isSettledWatchlist = (snapshot: StrategyControlSnapshot) =>
  snapshot.decision.state === 'watchlist' &&
  snapshot.decision.action === 'rescan' &&
  snapshot.passport.metrics.exact_verified

export const watchlistDetail = (snapshot: StrategyControlSnapshot) =>
  [
    snapshot.passport.metrics.exact_verified ? 'exact verified' : null,
    typeof snapshot.latest_health?.health_score === 'number'
      ? `health ${Math.round(snapshot.latest_health.health_score * 100)}%`
      : null,
    'forward shadow pending',
    'open Scan for a deeper rescan',
  ]
    .filter(Boolean)
    .join(' / ')

export const pausedSmartRunResult = (
  snapshot: StrategyControlSnapshot,
  label: string,
  progress: number,
  detail?: string,
  stage: SmartRunStage = 'scan_prepare',
): SmartRunResult => ({
  status: 'paused',
  message: snapshot.decision.reason || label,
  stage,
  label,
  detail: detail ?? snapshot.decision.label,
  progress,
  snapshot,
})

export const runningSmartRunResult = (
  snapshot: StrategyControlSnapshot,
  run?: OptimizerProgressLike | null,
): SmartRunResult => {
  const sourceRun = (run ?? snapshot.latest_optimizer_run) as OptimizerProgressLike | null
  return {
    status: 'running',
    message: optimizerRunMessage(sourceRun ?? { status: 'running' }),
    stage: 'scan_running',
    label: optimizerRunLabel(sourceRun),
    detail: sourceRun ? optimizerRunDetail(sourceRun) : undefined,
    progress: smartRunProgressFromOptimizer(sourceRun),
    runId: sourceRun?.id ?? sourceRun?.run_id ?? null,
    snapshot,
  }
}

export const scanLabelForDepth = (depth: SmartRunDepth) => {
  if (depth === 'market_fit') return 'Market fit'
  if (depth === 'deep') return 'Deep scan'
  return 'Smart scan'
}

export const scanNamePrefixForDepth = (depth: SmartRunDepth) => {
  if (depth === 'market_fit') return 'Market fit'
  if (depth === 'deep') return 'Deep import check'
  return 'Smart check'
}

export const optimizerPlanDetail = (plan: OptimizerPlanDetail) =>
  [
    `${plan.request.symbols.join(', ')} / ${plan.request.timeframes.join(', ')}`,
    `${plan.gridSource === 'ai' ? 'AI grid' : 'auto grid'} ${
      Object.keys(plan.request.param_overrides ?? {}).length
    } params`,
    `${plan.totalConfigs} configs`,
    plan.request.execution_mode,
    ...plan.gridDetails,
  ].join(' / ')
