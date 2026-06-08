import { Bot, Code2, FileText, Gauge } from 'lucide-react'
import type { StrategyControlSnapshot } from '../../../lib/api'
import { cn } from '../../../lib/cn'
import {
  decisionTone,
  formatCount,
  passportTone,
  toneClassName,
  type StrategyHubTone,
} from './strategyHubModel'
import {
  ACTIVE_SCAN_STATUSES,
  optimizerProgressFromSnapshot,
  progressDetailParts,
} from './strategySmartProgress'
import type { StrategyCardActionConfig } from './StrategyHubCardAction'
import { StrategyHubPassportActionsBar } from './StrategyHubPassportActionsBar'
import { StrategyHubPassportBody } from './StrategyHubPassportBody'
import { StrategyHubPassportCardHeader } from './StrategyHubPassportCardHeader'
import { StrategyHubPassportMetricStrip } from './StrategyHubPassportMetricStrip'
import {
  StrategyHubSmartRunProgressPanel,
  type StrategyHubSmartRunState,
} from './StrategyHubSmartRunProgressPanel'
import type { SavedScriptListItem } from '../../../lib/scriptCatalog'

export function HubStat({
  label,
  value,
  tone,
}: {
  label: string
  value: number
  tone: StrategyHubTone
}) {
  return (
    <div className={cn('rounded-lg border px-3 py-2', toneClassName[tone])}>
      <div className="text-[10px] font-semibold uppercase tracking-[0.14em] opacity-75">
        {label}
      </div>
      <div className="mt-1 text-lg font-semibold">{formatCount(value)}</div>
    </div>
  )
}

export function PassportListCard({
  active,
  error,
  onOpen,
  onOpenBots,
  onOpenScan,
  onOpenStudio,
  onOpenPassport,
  onRemoveFromWorkspace,
  onSmartRun,
  canCreateBot,
  canDelete,
  canOpenScan,
  canOpenStudio,
  canRunSmartCheck,
  isRemovingFromWorkspace,
  script,
  smartRun,
  snapshot,
}: {
  active: boolean
  error?: string
  onOpen: () => void
  onOpenBots: () => void
  onOpenScan: () => void
  onOpenStudio: () => void
  onOpenPassport: () => void
  onRemoveFromWorkspace: () => void
  onSmartRun: () => void
  canCreateBot: boolean
  canDelete: boolean
  canOpenScan: boolean
  canOpenStudio: boolean
  canRunSmartCheck: boolean
  isRemovingFromWorkspace?: boolean
  script: SavedScriptListItem
  smartRun?: StrategyHubSmartRunState
  snapshot?: StrategyControlSnapshot
}) {
  const passport = snapshot?.passport
  const decision = snapshot?.decision
  const latestRun = snapshot?.latest_optimizer_run
  const latestHealth = snapshot?.latest_health
  const radar = snapshot?.opportunity_radar
  const evidence = passport?.evidence
  const runningBots = snapshot?.bots.filter((bot) => bot.status === 'running').length ?? 0
  const activeTone = passport ? passportTone(passport.readiness_state) : decisionTone(decision?.state)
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
  const timelineItems = smartRun?.timeline?.slice(-3) ?? []
  const followupButtonLabel = needsExactFollowup
    ? 'Verify exact'
    : decision?.action === 'enable_radar'
      ? 'Enable radar'
      : needsScanFollowup
      ? 'Continue check'
      : isSettledWatchlist
        ? 'Refresh status'
        : 'Run rescan'
  const reasons = [
    ...(passport?.blockers ?? []),
    ...(passport?.warnings ?? []),
    ...(latestHealth?.reasons ?? []),
    ...(evidence?.stale_reasons ?? []),
  ].slice(0, 2)
  const secondaryActions: StrategyCardActionConfig[] = []
  if (canOpenStudio) {
    secondaryActions.push({
      key: 'edit',
      icon: <Code2 size={12} />,
      label: 'Edit',
      onClick: onOpenStudio,
    })
  }
  if (canOpenScan) {
    secondaryActions.push({
      key: 'scan',
      icon: <Gauge size={12} />,
      label: 'Scan',
      onClick: onOpenScan,
    })
  }
  if (canCreateBot) {
    secondaryActions.push({
      key: 'bot',
      icon: <Bot size={12} />,
      label: 'Create bot',
      onClick: onOpenBots,
      primary: true,
    })
  }
  const desktopActions: StrategyCardActionConfig[] = [
    { key: 'passport', icon: <FileText size={12} />, label: 'Passport', onClick: onOpenPassport },
    ...secondaryActions,
  ]

  return (
    <article
      className={cn(
        'flex min-h-[300px] flex-col rounded-lg border transition sm:min-h-[330px]',
        active
          ? 'border-[hsl(var(--primary)/0.34)] bg-[hsl(var(--surface-soft)/0.48)] shadow-[0_12px_26px_hsl(var(--shadow)/0.16)]'
          : 'border-border/65 bg-[hsl(var(--surface-soft)/0.14)] hover:border-[hsl(var(--primary)/0.18)] hover:bg-[hsl(var(--surface-soft)/0.24)]',
      )}
    >
      <StrategyHubPassportCardHeader
        activeTone={activeTone}
        canDelete={canDelete}
        error={error}
        isRemovingFromWorkspace={isRemovingFromWorkspace}
        onOpen={onOpen}
        onRemoveFromWorkspace={onRemoveFromWorkspace}
        readinessLabel={passport?.readiness_label ?? decision?.label}
        riskLevel={passport?.risk_level}
        script={script}
        trustScore={passport?.trust_score}
      />

      <StrategyHubPassportMetricStrip
        botsTotal={snapshot?.bots.length ?? 0}
        evidenceSlots={evidence?.market_slots}
        healthScore={latestHealth?.health_score}
        runningBots={runningBots}
        scanStatus={latestRun?.status}
      />

      <StrategyHubPassportBody
        decisionReason={decision?.reason}
        passport={passport}
        radar={radar}
        reasons={reasons}
      />

      {error ? (
        <div className="border-t border-[hsl(var(--tv-red)/0.24)] px-3 py-2 text-[11px] text-destructive">
          {error}
        </div>
      ) : null}

      <StrategyHubSmartRunProgressPanel
        canRunSmartCheck={canRunSmartCheck}
        effectiveSmartRunStatus={effectiveSmartRunStatus}
        evidence={evidence}
        followupButtonLabel={followupButtonLabel}
        onSmartRun={onSmartRun}
        progressLabel={progressLabel}
        progressMessage={progressMessage}
        progressParts={progressParts}
        smartRun={smartRun}
        smartRunProgress={smartRunProgress}
        timelineItems={timelineItems}
      />

      <StrategyHubPassportActionsBar
        desktopActions={desktopActions}
        onOpenPassport={onOpenPassport}
        secondaryActions={secondaryActions}
      />
    </article>
  )
}
