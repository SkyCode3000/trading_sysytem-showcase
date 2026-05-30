import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Clock3,
  Code2,
  FileText,
  Gauge,
  Loader2,
  MoreHorizontal,
  Radar,
  Trash2,
} from 'lucide-react'
import type { ReactNode } from 'react'
import type { StrategyControlSnapshot } from '../../../lib/api'
import { cn } from '../../../lib/cn'
import type { SavedScriptListItem } from '../../../lib/scriptCatalog'
import {
  decisionTone,
  formatCount,
  formatPercent,
  formatRelativeTime,
  passportTone,
  riskTone,
  stageTone,
  toneClassName,
  type StrategyHubTone,
} from './strategyHubModel'
import {
  ACTIVE_SCAN_STATUSES,
  optimizerProgressFromSnapshot,
  progressPct,
  progressDetailParts,
} from './strategySmartProgress'

type StrategyCardActionConfig = {
  key: string
  icon: ReactNode
  label: string
  onClick: () => void
  primary?: boolean
}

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
  smartRun?: {
    isRunning: boolean
    status?: string
    label?: string
    message?: string
    detail?: string
    error?: string
    progress?: number
    timeline?: {
      id?: string
      status?: string
      stageLabel?: string
      message?: string
      detail?: string
      progress?: number
      createdAt?: number
    }[]
  }
  snapshot?: StrategyControlSnapshot
}) {
  const passport = snapshot?.passport
  const decision = snapshot?.decision
  const latestRun = snapshot?.latest_optimizer_run
  const latestHealth = snapshot?.latest_health
  const radar = snapshot?.opportunity_radar
  const bestOpportunity = radar?.best_opportunity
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
  const radarTone = radar ? radarToneForStatus(radar.status) : 'neutral'
  const radarTiming = formatRadarTiming(radar?.status === 'running' ? null : radar?.next_run_at)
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
      <div className="flex items-start justify-between gap-4 px-4 py-4">
        <div className="min-w-0">
          <button
            type="button"
            onClick={onOpen}
            className="block max-w-full truncate text-left text-base font-semibold text-foreground transition hover:text-[hsl(var(--primary)/0.95)]"
            title={script.name}
          >
            {script.name}
          </button>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <span
              className={cn(
                'inline-flex max-w-full rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.10em]',
                toneClassName[activeTone],
              )}
            >
              <span className="truncate">
                {passport?.readiness_label ?? decision?.label ?? (error ? 'unavailable' : 'checking')}
              </span>
            </span>
            <span
              className={cn(
                'inline-flex rounded-full border px-2 py-0.5 text-[10px] font-medium capitalize',
                toneClassName[riskTone(passport?.risk_level)],
              )}
            >
              {passport?.risk_level ?? 'risk'}
            </span>
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
            <span className="inline-flex items-center gap-1">
              <Clock3 size={11} />
              {formatRelativeTime(script.updatedAt)}
            </span>
            <span>v{script.version}</span>
          </div>
        </div>
        <div className="flex shrink-0 items-start gap-2">
          <div className="rounded-lg border border-border/60 bg-[hsl(var(--surface-soft)/0.24)] px-3 py-2 text-right">
            <div className="text-xl font-semibold text-foreground">
              {formatPercent(passport?.trust_score)}
            </div>
            <div className="mt-1 text-[10px] uppercase tracking-[0.12em] text-muted-foreground">
              Trust
            </div>
          </div>
          {canDelete ? (
            <button
              type="button"
              onClick={onRemoveFromWorkspace}
              disabled={isRemovingFromWorkspace}
              aria-label="Delete from workspace"
              title="Delete from workspace"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-transparent text-muted-foreground transition hover:border-[hsl(var(--tv-red)/0.30)] hover:bg-[hsl(var(--tv-red)/0.10)] hover:text-destructive disabled:pointer-events-none disabled:opacity-60"
            >
              {isRemovingFromWorkspace ? (
                <Loader2 size={13} className="animate-spin" />
              ) : (
                <Trash2 size={13} />
              )}
            </button>
          ) : null}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-px border-y border-border/45 bg-border/35 text-xs min-[520px]:grid-cols-4">
        <div className="bg-[hsl(var(--surface)/0.74)] px-4 py-3">
          <div className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
            Health
          </div>
          <div className="mt-1 font-semibold text-foreground">
            {formatPercent(latestHealth?.health_score)}
          </div>
        </div>
        <div className="bg-[hsl(var(--surface)/0.74)] px-4 py-3">
          <div className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
            Scan
          </div>
          <div className="mt-1 truncate font-semibold text-foreground">
            {latestRun?.status ?? '-'}
          </div>
        </div>
        <div className="bg-[hsl(var(--surface)/0.74)] px-4 py-3">
          <div className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
            Evidence
          </div>
          <div className="mt-1 font-semibold text-foreground">
            {formatCount(evidence?.market_slots)}
          </div>
        </div>
        <div className="bg-[hsl(var(--surface)/0.74)] px-4 py-3">
          <div className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
            Bots
          </div>
          <div className="mt-1 font-semibold text-foreground">
            {runningBots}/{snapshot?.bots.length ?? 0}
          </div>
        </div>
      </div>

      <div className="flex flex-1 flex-col gap-3 px-4 py-4">
        <div className="grid grid-cols-5 gap-1.5">
          {(passport?.stages ?? []).slice(0, 5).map((stage) => (
            <div
              key={stage.id}
              className={cn(
                'min-h-14 rounded-lg border px-2 py-2 text-center',
                toneClassName[stageTone(stage.status)],
              )}
              title={stage.detail}
            >
              <div className="truncate text-[11px] font-semibold">{stage.label}</div>
              <div className="mt-1 truncate text-[10px] uppercase tracking-[0.08em] opacity-75">
                {stage.status}
              </div>
            </div>
          ))}
          {!passport ? (
            <div className="col-span-5 rounded-lg border border-border/55 bg-[hsl(var(--surface-soft)/0.18)] px-3 py-3 text-xs text-muted-foreground">
              Checking passport state...
            </div>
          ) : null}
        </div>

        <div className="min-h-10 text-xs leading-5 text-muted-foreground">
          {passport?.reason ?? decision?.reason ?? 'Strategy passport is being prepared.'}
        </div>

        {reasons.length > 0 ? (
          <div className="flex flex-wrap gap-1.5">
            {reasons.map((reason) => (
              <span
                key={reason}
                className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-border/60 bg-[hsl(var(--surface-soft)/0.24)] px-2 py-1 text-[11px] text-muted-foreground"
                title={reason}
              >
                <AlertTriangle size={11} className="shrink-0" />
                <span className="truncate">{reason}</span>
              </span>
            ))}
          </div>
        ) : null}

        {radar ? (
          <div
            className={cn(
              'grid gap-2 rounded-lg border px-3 py-2 text-[11px] sm:grid-cols-[auto_minmax(0,1fr)]',
              toneClassName[radarTone],
            )}
            title={radar.detail}
          >
            <div className="flex items-center gap-1.5 font-semibold">
              <Radar size={12} />
              <span>{radar.label}</span>
            </div>
            <div className="flex min-w-0 flex-wrap gap-1.5 sm:justify-end">
              {radar.action_mode ? (
                <span className="rounded-full border border-current/25 px-2 py-0.5">
                  {radar.action_mode}
                </span>
              ) : null}
              <span className="rounded-full border border-current/25 px-2 py-0.5">
                exact {radar.requires_exact_verification ? 'gate' : 'manual'}
              </span>
              {radarTiming ? (
                <span className="rounded-full border border-current/25 px-2 py-0.5">
                  next {radarTiming}
                </span>
              ) : null}
            </div>
            {bestOpportunity ? (
              <div className="min-w-0 space-y-1.5 sm:col-span-2">
                <div className="flex flex-wrap items-center gap-1.5 text-foreground">
                  <span className="font-semibold">
                    {bestOpportunity.symbol} / {bestOpportunity.timeframe}
                  </span>
                  <span className="rounded-full border border-current/20 px-2 py-0.5 text-[10px]">
                    {formatOpportunityMetric(bestOpportunity.score, bestOpportunity.score_metric)}
                  </span>
                  <span className="rounded-full border border-current/20 px-2 py-0.5 text-[10px]">
                    health {formatPercent(bestOpportunity.health_score)}
                  </span>
                  <span className="rounded-full border border-current/20 px-2 py-0.5 text-[10px]">
                    {bestOpportunity.num_trades} trades
                  </span>
                  <span className="rounded-full border border-current/20 px-2 py-0.5 text-[10px]">
                    DD {bestOpportunity.max_drawdown_pct.toFixed(1)}%
                  </span>
                </div>
                {bestOpportunity.inputs.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5 text-muted-foreground">
                    {bestOpportunity.inputs.slice(0, 4).map((input) => (
                      <span
                        key={input.id}
                        className="max-w-full truncate rounded-full border border-border/45 bg-[hsl(var(--surface-soft)/0.20)] px-2 py-0.5 text-[10px]"
                        title={`${input.id}: ${input.value}`}
                      >
                        {input.id}: {input.value}
                      </span>
                    ))}
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
        ) : null}
      </div>

      {error ? (
        <div className="border-t border-[hsl(var(--tv-red)/0.24)] px-3 py-2 text-[11px] text-destructive">
          {error}
        </div>
      ) : null}

      <div className="border-t border-border/45 px-4 py-3">
        {canRunSmartCheck ? (
          <button
            type="button"
            onClick={onSmartRun}
            disabled={smartRun?.isRunning}
            className="inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-lg border border-[hsl(var(--primary)/0.24)] bg-[hsl(var(--primary)/0.11)] px-3 text-xs font-semibold text-[hsl(var(--primary)/0.95)] transition hover:bg-[hsl(var(--primary)/0.17)] disabled:pointer-events-none disabled:opacity-60"
          >
            {smartRun?.isRunning ? (
              <Loader2 size={13} className="animate-spin" />
            ) : (
              <CheckCircle2 size={13} />
            )}
            {smartRun?.isRunning
              ? 'Checking...'
              : smartRun?.status === 'error'
                ? 'Retry check'
                : effectiveSmartRunStatus === 'running'
                  ? 'Continue check'
                : effectiveSmartRunStatus === 'done'
                  ? 'Check again'
                : effectiveSmartRunStatus === 'paused'
                  ? followupButtonLabel
                  : 'Check strategy'}
          </button>
        ) : null}
        {progressMessage ? (
          <div
            className={cn(
              'rounded-lg border border-border/55 bg-[hsl(var(--surface-soft)/0.14)] px-2.5 py-2',
              canRunSmartCheck && 'mt-2',
            )}
          >
            <div className="flex items-center justify-between gap-2 text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
              <span className="truncate">{progressLabel}</span>
              {smartRunProgress !== undefined ? (
                <span>{Math.round(smartRunProgress * 100)}%</span>
              ) : null}
            </div>
            {smartRunProgress !== undefined ? (
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[hsl(var(--surface-soft)/0.58)]">
                <div
                  className={cn(
                    'h-full rounded-full transition-all',
                    smartRun?.error
                      ? 'bg-[hsl(var(--tv-red)/0.86)]'
                      : effectiveSmartRunStatus === 'done'
                        ? 'bg-[hsl(var(--tv-green)/0.86)]'
                        : 'bg-[hsl(var(--primary)/0.86)]',
                  )}
                  style={{ width: `${Math.round(smartRunProgress * 100)}%` }}
                />
              </div>
            ) : null}
            <div
              className={cn(
                'mt-2 line-clamp-2 text-[11px] leading-5',
                smartRun?.error ? 'text-destructive' : 'text-muted-foreground',
              )}
              title={progressMessage}
            >
              {progressMessage}
            </div>
            {progressParts.length > 0 ? (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {progressParts.map((part) => (
                  <span
                    key={part}
                    className="max-w-full truncate rounded-full border border-border/55 bg-[hsl(var(--surface-soft)/0.24)] px-2 py-0.5 text-[10px] leading-4 text-muted-foreground/85"
                    title={part}
                  >
                    {part}
                  </span>
                ))}
              </div>
            ) : null}
            {timelineItems.length > 0 ? (
              <div className="mt-2 max-h-28 space-y-1.5 overflow-y-auto border-t border-border/45 pt-2 pr-1">
                {timelineItems.map((item, index) => {
                  const pct = progressPct(item.progress)
                  const title = [item.stageLabel, item.status].filter(Boolean).join(' · ')
                  const body = item.detail ?? item.message
                  return (
                    <div
                      key={item.id ?? `${item.stageLabel ?? 'event'}-${index}`}
                      className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-2 text-[10px] leading-4"
                      title={body}
                    >
                      <span className="mt-1 h-1.5 w-1.5 rounded-full bg-[hsl(var(--primary)/0.82)]" />
                      <span className="min-w-0">
                        <span className="block truncate font-semibold text-foreground/80">
                          {title || 'Certification event'}
                        </span>
                        {body ? (
                          <span className="block truncate text-muted-foreground">
                            {body}
                          </span>
                        ) : null}
                      </span>
                      {pct === null ? null : (
                        <span className="text-muted-foreground/80">{pct}%</span>
                      )}
                    </div>
                  )
                })}
              </div>
            ) : null}
            {evidence ? (
              <div className="mt-2 flex flex-wrap gap-1.5">
                <span
                  className="max-w-full truncate rounded-full border border-border/55 bg-[hsl(var(--surface-soft)/0.24)] px-2 py-0.5 text-[10px] leading-4 text-muted-foreground/85"
                  title={`${evidence.market_slots} checked symbol/timeframe slots`}
                >
                  coverage {formatPercent(evidence.coverage_score)}
                </span>
                {typeof evidence.confidence_score === 'number' ? (
                  <span
                    className="max-w-full truncate rounded-full border border-border/55 bg-[hsl(var(--surface-soft)/0.24)] px-2 py-0.5 text-[10px] leading-4 text-muted-foreground/85"
                    title="Health confidence"
                  >
                    confidence {formatPercent(evidence.confidence_score)}
                  </span>
                ) : null}
                {evidence.stale ? (
                  <span
                    className="max-w-full truncate rounded-full border border-[hsl(var(--tv-red)/0.28)] bg-[hsl(var(--tv-red)/0.08)] px-2 py-0.5 text-[10px] leading-4 text-destructive"
                    title={evidence.stale_reasons.join(' / ')}
                  >
                    stale evidence
                  </span>
                ) : null}
              </div>
            ) : null}
          </div>
        ) : null}
      </div>

      <div className="border-t border-border/45 px-4 py-3">
        <div
          className={cn(
            'grid gap-2 min-[520px]:hidden',
            secondaryActions.length > 0 ? 'grid-cols-2' : 'grid-cols-1',
          )}
        >
          <StrategyCardAction icon={<FileText size={12} />} label="Passport" onClick={onOpenPassport} />
          {secondaryActions.length > 0 ? (
            <details className="group">
              <summary className="inline-flex min-h-9 w-full cursor-pointer list-none items-center justify-center gap-1.5 rounded-lg border border-border/65 bg-[hsl(var(--surface-soft)/0.20)] px-2 text-xs font-medium text-foreground transition hover:border-[hsl(var(--primary)/0.28)] hover:bg-[hsl(var(--surface-soft)/0.42)] [&::-webkit-details-marker]:hidden">
                <MoreHorizontal size={12} />
                More
              </summary>
              <div className="mt-2 grid gap-2 rounded-lg border border-border/55 bg-[hsl(var(--surface-soft)/0.16)] p-2">
                {secondaryActions.map((action) => (
                  <StrategyCardAction
                    key={action.key}
                    icon={action.icon}
                    label={action.label}
                    onClick={action.onClick}
                    primary={action.primary}
                  />
                ))}
              </div>
            </details>
          ) : null}
        </div>
        <div
          className="hidden gap-2 min-[520px]:grid"
          style={{ gridTemplateColumns: `repeat(${desktopActions.length}, minmax(0, 1fr))` }}
        >
          {desktopActions.map((action) => (
            <StrategyCardAction
              key={action.key}
              icon={action.icon}
              label={action.label}
              onClick={action.onClick}
              primary={action.primary}
            />
          ))}
        </div>
      </div>
    </article>
  )
}

function StrategyCardAction({
  icon,
  label,
  onClick,
  primary = false,
}: {
  icon: ReactNode
  label: string
  onClick: () => void
  primary?: boolean
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg border px-2 text-xs font-medium transition',
        primary
          ? 'border-[hsl(var(--primary)/0.24)] bg-[hsl(var(--primary)/0.10)] font-semibold text-[hsl(var(--primary)/0.95)] hover:bg-[hsl(var(--primary)/0.16)]'
          : 'border-border/65 bg-[hsl(var(--surface-soft)/0.20)] text-foreground hover:border-[hsl(var(--primary)/0.28)] hover:bg-[hsl(var(--surface-soft)/0.42)]',
      )}
    >
      {icon}
      {label}
    </button>
  )
}

const radarToneForStatus = (status?: string | null): StrategyHubTone => {
  if (status === 'running') return 'running'
  if (status === 'observing' || status === 'scheduled') return 'good'
  if (status === 'error') return 'bad'
  if (status === 'paused' || status === 'missing') return 'warn'
  return 'neutral'
}

const formatRadarTiming = (value?: number | null) => {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null
  const diffMs = value - Date.now()
  const absMs = Math.abs(diffMs)
  const suffix = diffMs < 0 ? ' ago' : ''
  const prefix = diffMs >= 0 ? 'in ' : ''
  if (absMs < 60_000) return diffMs >= 0 ? 'soon' : 'now'
  if (absMs < 3_600_000) return `${prefix}${Math.max(1, Math.round(absMs / 60_000))}m${suffix}`
  if (absMs < 86_400_000) return `${prefix}${Math.round(absMs / 3_600_000)}h${suffix}`
  return `${prefix}${Math.round(absMs / 86_400_000)}d${suffix}`
}

const formatOpportunityMetric = (value: number, metric: string) => {
  const label = metricLabel(metric)
  if (!Number.isFinite(value)) return `${label} -`
  if (metric === 'win_rate') {
    return `${label} ${(value > 1 ? value : value * 100).toFixed(1)}%`
  }
  if (metric === 'total_return' || metric === 'total_return_pct') {
    return `${label} ${value.toFixed(1)}%`
  }
  if (metric === 'min_drawdown') {
    return `${label} ${Math.abs(value).toFixed(1)}%`
  }
  return `${label} ${value.toFixed(2)}`
}

const metricLabel = (metric: string) => {
  switch (metric) {
    case 'sharpe':
      return 'Sharpe'
    case 'profit_factor':
      return 'PF'
    case 'win_rate':
      return 'Win'
    case 'min_drawdown':
      return 'Drawdown'
    case 'total_return':
    case 'total_return_pct':
      return 'Return'
    default:
      return metric
  }
}
