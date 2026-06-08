import type { StrategyControlSnapshot } from '../../../lib/api'
import {
  ACTIVE_SCAN_STATUSES,
  optimizerProgressFromSnapshot,
  progressDetailParts,
} from './strategySmartProgress'
import type { StrategyHubSmartRunState } from './StrategyHubSmartRunProgressPanel'

type PassportCardProgressInput = {
  decision?: StrategyControlSnapshot['decision']
  latestRun?: StrategyControlSnapshot['latest_optimizer_run']
  passport?: StrategyControlSnapshot['passport']
  smartRun?: StrategyHubSmartRunState
}

type PassportCardReasonsInput = {
  evidence?: StrategyControlSnapshot['passport']['evidence']
  latestHealth?: StrategyControlSnapshot['latest_health']
  passport?: StrategyControlSnapshot['passport']
}

export const passportCardReasons = ({
  evidence,
  latestHealth,
  passport,
}: PassportCardReasonsInput) =>
  [
    ...(passport?.blockers ?? []),
    ...(passport?.warnings ?? []),
    ...(latestHealth?.reasons ?? []),
    ...(evidence?.stale_reasons ?? []),
  ].slice(0, 2)

export const buildPassportCardProgressView = ({
  decision,
  latestRun,
  passport,
  smartRun,
}: PassportCardProgressInput) => {
  const isActiveScan = Boolean(latestRun?.status && ACTIVE_SCAN_STATUSES.has(latestRun.status))
  const needsScanFollowup = Boolean(
    decision &&
      (decision.state === 'needs_optimization' ||
        decision.state === 'needs_health_scan' ||
        decision.action === 'enable_radar' ||
        decision.action === 'optimize'),
  )
  const needsExactFollowup = decision?.action === 'verify_exact'
  const needsRescanFollowup = decision?.action === 'rescan'
  const hasPendingFollowup = needsScanFollowup || needsExactFollowup || needsRescanFollowup
  const shouldReflectDecisionFollowup = Boolean(
    hasPendingFollowup && !smartRun?.isRunning && smartRun?.status !== 'error',
  )
  const isSettledWatchlist = Boolean(
    decision?.state === 'watchlist' &&
      decision.action === 'rescan' &&
      passport?.metrics.exact_verified,
  )
  const effectiveSmartRunStatus =
    shouldReflectDecisionFollowup && ['done', 'paused', undefined].includes(smartRun?.status)
      ? 'paused'
      : smartRun?.status
  const followupLabel = needsExactFollowup
    ? 'Exact check needed'
    : decision?.action === 'enable_radar'
      ? 'Radar needed'
      : needsScanFollowup
      ? 'Scan needed'
      : isSettledWatchlist
        ? 'Watchlist'
        : 'Rescan needed'
  const followupDetail = needsExactFollowup
    ? 'Run CPU Exact verification'
    : decision?.action === 'enable_radar'
      ? 'Enable recurring CPU Adaptive market radar'
      : needsScanFollowup
      ? 'Run CPU Adaptive or CPU Exact scan'
      : isSettledWatchlist
        ? 'Exact verified / forward shadow pending / open Scan for a deeper rescan'
        : 'Run a fresh scan to refresh health'
  const smartRunDetail =
    shouldReflectDecisionFollowup
      ? [followupDetail, smartRun?.detail].filter(Boolean).join(' / ')
      : smartRun?.detail
  const optimizerProgress = optimizerProgressFromSnapshot(latestRun)
  const rawSmartRunProgress =
    shouldReflectDecisionFollowup
      ? needsExactFollowup
        ? 0.86
        : needsScanFollowup
          ? 0.72
          : isSettledWatchlist
            ? 0.88
            : 0.78
      : typeof smartRun?.progress === 'number' && Number.isFinite(smartRun.progress)
        ? Math.max(0, Math.min(1, smartRun.progress))
        : null
  const smartRunProgress =
    smartRun?.isRunning && rawSmartRunProgress !== null
      ? Math.min(0.96, rawSmartRunProgress)
      : rawSmartRunProgress !== null
        ? rawSmartRunProgress
        : smartRun?.isRunning
          ? 0.08
          : isActiveScan && optimizerProgress !== null
            ? Math.min(0.96, 0.55 + optimizerProgress * 0.38)
            : undefined
  const progressParts = progressDetailParts(
    smartRunDetail ? { detail: smartRunDetail } : smartRun,
    latestRun,
  )
  const progressMessage =
    smartRun?.error ??
    (shouldReflectDecisionFollowup
      ? decision?.reason ?? smartRun?.message
      : smartRun?.message) ??
    (isActiveScan
      ? `Optimizer ${latestRun?.status ?? 'running'}${
          optimizerProgress === null ? '' : ` ${Math.round(optimizerProgress * 100)}%`
        }`
      : null)
  const progressLabel =
    shouldReflectDecisionFollowup
      ? followupLabel
      : smartRun?.label ?? (isActiveScan ? 'Active scan' : 'Smart run')
  const followupButtonLabel = needsExactFollowup
    ? 'Verify exact'
    : decision?.action === 'enable_radar'
      ? 'Enable radar'
      : needsScanFollowup
      ? 'Continue check'
      : isSettledWatchlist
        ? 'Refresh status'
        : 'Run rescan'

  return {
    effectiveSmartRunStatus,
    followupButtonLabel,
    progressLabel,
    progressMessage,
    progressParts,
    smartRunProgress,
    timelineItems: smartRun?.timeline?.slice(-3) ?? [],
  }
}
