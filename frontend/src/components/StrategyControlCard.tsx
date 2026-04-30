import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Bot,
  Code2,
  Gauge,
  Play,
  RefreshCw,
  ShieldCheck,
  Square,
} from 'lucide-react'
import { api, type StrategyControlSnapshot } from '../lib/api'
import { cn } from '../lib/cn'
import useStrategyControlAutoChecks from './strategyControl/useStrategyControlAutoChecks'
import Button from './ui/Button'

type StrategyControlCardProps = {
  scriptId?: string | null
  scriptName?: string | null
  context?: 'studio' | 'lab' | 'scan' | 'bots'
  compact?: boolean
  className?: string
  onOpenStudio?: () => void
  onOpenScan?: () => void
  onOpenBots?: () => void
}

type Tone = 'good' | 'warn' | 'bad' | 'neutral' | 'running'

const toneClassName: Record<Tone, string> = {
  good: 'border-[hsl(var(--tv-green)/0.28)] bg-[hsl(var(--tv-green)/0.10)] text-[hsl(var(--tv-green))]',
  warn: 'border-[hsl(var(--tv-amber)/0.32)] bg-[hsl(var(--tv-amber)/0.11)] text-[hsl(var(--tv-amber))]',
  bad: 'border-[hsl(var(--tv-red)/0.34)] bg-[hsl(var(--tv-red)/0.11)] text-destructive',
  neutral: 'border-border/70 bg-[hsl(var(--surface-soft)/0.52)] text-muted-foreground',
  running: 'border-[hsl(var(--primary)/0.28)] bg-[hsl(var(--primary)/0.10)] text-[hsl(var(--primary)/0.94)]',
}

const stateTone = (state?: string): Tone => {
  if (!state) return 'neutral'
  if (state === 'ready' || state === 'running') return 'good'
  if (state === 'stop_required' || state === 'blocked') return 'bad'
  if (state === 'optimizing' || state === 'preparing') return 'running'
  return 'warn'
}

const compileTone = (status?: string): Tone => {
  if (status === 'completed') return 'good'
  if (status === 'failed') return 'bad'
  if (status === 'queued' || status === 'running' || status === 'pending') return 'running'
  return 'warn'
}

const healthTone = (snapshot?: StrategyControlSnapshot | null): Tone => {
  const health = snapshot?.latest_health
  if (!health) return 'warn'
  if (health.monitor_state === 'enabled') return 'good'
  if (health.monitor_state === 'disabled') return 'bad'
  return 'warn'
}

const passportTone = (state?: string): Tone => {
  if (!state) return 'neutral'
  if (state === 'running' || state === 'ready_for_paper' || state === 'ready_to_connect') {
    return 'good'
  }
  if (state === 'blocked' || state === 'stop_required') return 'bad'
  if (state === 'preparing' || state === 'scan_running') return 'running'
  return 'warn'
}

const riskTone = (risk?: string): Tone => {
  if (risk === 'low') return 'good'
  if (risk === 'medium') return 'warn'
  if (risk === 'high') return 'bad'
  return 'neutral'
}

const stageTone = (status?: string): Tone => {
  if (status === 'passed' || status === 'running') return 'good'
  if (status === 'current') return 'running'
  if (status === 'blocked') return 'bad'
  if (status === 'locked') return 'warn'
  return 'neutral'
}

const formatPercent = (value?: number | null) =>
  typeof value === 'number' && Number.isFinite(value) ? `${Math.round(value * 100)}%` : '-'

const formatCount = (value?: number | null) =>
  typeof value === 'number' && Number.isFinite(value) ? value.toLocaleString() : '-'

const formatElapsed = (value?: number | null) => {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '-'
  if (value < 1000) return `${value} ms`
  return `${(value / 1000).toFixed(value < 10_000 ? 1 : 0)} s`
}

const formatProgress = (value?: number | null) =>
  typeof value === 'number' && Number.isFinite(value) ? `${Math.round(value * 100)}%` : 'live'

const formatActionTime = (value: number) =>
  new Date(value).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })

const statClassName =
  'min-w-[118px] rounded-lg border border-border/55 bg-[hsl(var(--surface)/0.38)] px-3 py-2'

const actionLabel = (action?: string, fallback?: string) => {
  switch (action) {
    case 'would_compile':
    case 'compile':
      return 'Compile'
    case 'would_optimize':
    case 'optimize':
      return 'Run scan'
    case 'would_rescan':
    case 'rescan':
      return 'Rescan'
    case 'would_verify_exact':
    case 'verify_exact':
      return 'Verify exact'
    case 'would_create_bot':
    case 'create_bot':
      return 'Create bot'
    case 'would_start_bot':
    case 'start_bot':
      return 'Start bot'
    case 'would_stop_bot':
    case 'stop_bot':
      return 'Stop bot'
    default:
      return fallback ?? 'Run action'
  }
}

const actionOutcomeLabel = (outcome: string, applied: boolean) => {
  if (outcome === 'dry_run') return 'suggested'
  if (applied) return 'applied'
  return outcome
}

const canRunBackendAction = (snapshot: StrategyControlSnapshot | null, action?: string) => {
  if (!snapshot || !action || action === 'wait' || action === 'monitor') return false
  if (action === 'optimize') {
    return snapshot.schedules.length > 0 || Boolean(snapshot.latest_optimizer_run)
  }
  return ['compile', 'rescan', 'verify_exact', 'create_bot', 'start_bot', 'stop_bot'].includes(action)
}

export default function StrategyControlCard({
  scriptId,
  scriptName,
  context = 'studio',
  compact = false,
  className,
  onOpenStudio,
  onOpenScan,
  onOpenBots,
}: StrategyControlCardProps) {
  const [snapshot, setSnapshot] = useState<StrategyControlSnapshot | null>(null)
  const [isLoading, setIsLoading] = useState(false)
  const [isActionRunning, setIsActionRunning] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [actionNotice, setActionNotice] = useState<string | null>(null)
  const {
    autoError,
    autoNotice,
    autoStage,
    isAutoRunning,
    runAutoChecks,
    stopAutoChecks,
  } = useStrategyControlAutoChecks({
    scriptId,
    snapshot,
    setSnapshot,
  })

  const load = useCallback(async () => {
    if (!scriptId) {
      setSnapshot(null)
      setError(null)
      return
    }
    setIsLoading(true)
    setError(null)
    try {
      const next = await api.strategyControlStatus(scriptId)
      setSnapshot(next)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load control snapshot')
    } finally {
      setIsLoading(false)
    }
  }, [scriptId])

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    if (!scriptId) return
    const timer = window.setInterval(() => {
      void load()
    }, 30_000)
    return () => window.clearInterval(timer)
  }, [load, scriptId])

  const decision = snapshot?.decision

  const runControlAction = useCallback(async () => {
    const action = decision?.action
    if (!scriptId || !action) return
    if (!canRunBackendAction(snapshot, action)) {
      if (action === 'compile') onOpenStudio?.()
      else if (action === 'start_bot' || action === 'stop_bot' || action === 'create_bot') onOpenBots?.()
      else onOpenScan?.()
      return
    }

    setIsActionRunning(true)
    setError(null)
    setActionNotice(null)
    try {
      const response = await api.strategyControlAction(scriptId, { action })
      setSnapshot(response.snapshot)
      setActionNotice(response.action.reason)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to run control action')
    } finally {
      setIsActionRunning(false)
    }
  }, [decision?.action, onOpenBots, onOpenScan, onOpenStudio, scriptId, snapshot])

  const primaryAction = useMemo(() => {
    const action = decision?.action
    if (!action || action === 'wait' || action === 'monitor') return null
    if (canRunBackendAction(snapshot, action)) {
      return {
        label: actionLabel(action, decision.label),
        onClick: runControlAction,
        variant: action === 'stop_bot' ? ('danger' as const) : ('primary' as const),
      }
    }
    if (action === 'compile') {
      return {
        label: context === 'studio' ? 'Open Studio' : 'Studio',
        onClick: onOpenStudio,
        variant: 'secondary' as const,
      }
    }
    if (action === 'start_bot' || action === 'stop_bot' || action === 'create_bot') {
      return {
        label: context === 'bots' ? decision.label : 'Open Bots',
        onClick: onOpenBots,
        variant: 'secondary' as const,
      }
    }
    return {
      label: context === 'scan' ? decision.label : 'Open Scan',
      onClick: onOpenScan,
      variant: 'secondary' as const,
    }
  }, [context, decision, onOpenBots, onOpenScan, onOpenStudio, runControlAction, snapshot])

  const passport = snapshot?.passport
  const runningBots = snapshot?.bots.filter((bot) => bot.status === 'running').length ?? 0
  const title = snapshot?.script.name ?? scriptName ?? 'Strategy status'
  const reasons = [
    ...(passport?.blockers ?? decision?.blockers ?? []),
    ...(passport?.warnings ?? decision?.warnings ?? []),
    ...(snapshot?.latest_health?.reasons ?? []),
  ].slice(0, compact ? 2 : 3)
  const recentActions = snapshot?.actions.slice(0, compact ? 1 : 3) ?? []

  if (!scriptId) {
    return (
      <section className={cn('shell-panel-soft rounded-lg px-4 py-3', className)}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border/65 bg-[hsl(var(--surface-soft)/0.48)] text-muted-foreground">
              <ShieldCheck size={16} />
            </span>
            <div className="min-w-0">
              <div className="text-sm font-semibold text-foreground">Strategy status</div>
              <div className="truncate text-xs text-muted-foreground">
                Select a saved strategy.
              </div>
            </div>
          </div>
        </div>
      </section>
    )
  }

  return (
    <section className={cn('shell-panel-soft rounded-lg px-4 py-3', className)}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <span
            className={cn(
              'inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border',
              toneClassName[stateTone(decision?.state)],
            )}
          >
            <ShieldCheck size={16} />
          </span>
          <div className="min-w-0">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <h2 className="truncate text-sm font-semibold text-foreground">{title}</h2>
              <span
                className={cn(
                  'inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.12em]',
                  toneClassName[stateTone(decision?.state)],
                )}
              >
                {decision?.label ?? (isLoading ? 'Loading' : 'No snapshot')}
              </span>
            </div>
            <p className="mt-1 max-w-3xl text-xs leading-5 text-muted-foreground">
              {autoError ?? error ?? autoNotice ?? actionNotice ?? decision?.reason ?? 'Checking strategy state.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {context === 'lab' && !compact ? (
            <Button
              variant={isAutoRunning ? 'danger' : 'primary'}
              size="xs"
              onClick={isAutoRunning ? stopAutoChecks : runAutoChecks}
              disabled={isLoading || isActionRunning}
            >
              {isAutoRunning ? <Square size={13} /> : <Play size={13} />}
              {isAutoRunning ? 'Stop checks' : 'Run checks'}
            </Button>
          ) : null}
          {primaryAction?.onClick ? (
            <Button
              variant={primaryAction.variant}
              size="xs"
              onClick={primaryAction.onClick}
              disabled={isActionRunning || isLoading || isAutoRunning}
            >
              {isActionRunning ? <RefreshCw size={13} className="animate-spin" /> : null}
              {primaryAction.label}
              {!isActionRunning ? <ArrowRight size={13} /> : null}
            </Button>
          ) : null}
          <Button variant="ghost" size="xs" onClick={() => void load()} disabled={isLoading}>
            <RefreshCw size={13} className={isLoading ? 'animate-spin' : undefined} />
            Refresh
          </Button>
        </div>
      </div>

      {context === 'lab' && !compact && autoStage ? (
        <div className="mt-3 rounded-lg border border-[hsl(var(--primary)/0.24)] bg-[hsl(var(--primary)/0.07)] px-3 py-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-foreground">{autoStage.label}</span>
            <span className="font-medium text-[hsl(var(--primary)/0.95)]">
              {formatProgress(autoStage.progress)}
            </span>
          </div>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[hsl(var(--surface-soft)/0.72)]">
            <div
              className={cn(
                'h-full rounded-full bg-[hsl(var(--primary)/0.88)] transition-all duration-500',
                typeof autoStage.progress === 'number' ? '' : 'animate-pulse',
              )}
              style={{
                width:
                  typeof autoStage.progress === 'number'
                    ? `${Math.max(3, Math.min(100, autoStage.progress * 100))}%`
                    : '34%',
              }}
            />
          </div>
          <div className="mt-1.5 truncate text-[11px] text-muted-foreground" title={autoStage.detail}>
            {autoStage.detail}
          </div>
        </div>
      ) : null}

      {snapshot ? (
        <>
          {passport ? (
            <div className="mt-3 rounded-lg border border-border/55 bg-[hsl(var(--surface)/0.30)] px-3 py-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex min-w-0 flex-wrap items-center gap-2">
                    <span className="text-xs font-semibold text-foreground">Strategy Passport</span>
                    <span
                      className={cn(
                        'inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.12em]',
                        toneClassName[passportTone(passport.readiness_state)],
                      )}
                    >
                      {passport.readiness_label}
                    </span>
                  </div>
                  <p className="mt-1 max-w-3xl text-xs leading-5 text-muted-foreground">
                    {passport.reason}
                  </p>
                </div>

                <div className="flex shrink-0 flex-wrap gap-2">
                  <div className="min-w-[74px] rounded-lg border border-border/55 bg-[hsl(var(--surface-soft)/0.36)] px-2.5 py-2">
                    <div className="text-[10px] uppercase tracking-[0.12em] text-muted-foreground">
                      Trust
                    </div>
                    <div className="mt-0.5 text-sm font-semibold text-foreground">
                      {formatPercent(passport.trust_score)}
                    </div>
                  </div>
                  <div
                    className={cn(
                      'min-w-[74px] rounded-lg border px-2.5 py-2',
                      toneClassName[riskTone(passport.risk_level)],
                    )}
                  >
                    <div className="text-[10px] uppercase tracking-[0.12em] opacity-80">
                      Risk
                    </div>
                    <div className="mt-0.5 text-sm font-semibold capitalize">
                      {passport.risk_level}
                    </div>
                  </div>
                </div>
              </div>

              <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-8">
                {passport.stages.map((stage) => (
                  <div
                    key={stage.id}
                    className={cn(
                      'min-h-[64px] rounded-lg border px-2.5 py-2',
                      toneClassName[stageTone(stage.status)],
                    )}
                    title={stage.detail}
                  >
                    <div className="truncate text-[11px] font-semibold">{stage.label}</div>
                    <div className="mt-1 truncate text-[10px] capitalize opacity-80">
                      {stage.status}
                    </div>
                    {!compact ? (
                      <div className="mt-1 line-clamp-2 text-[10px] leading-4 opacity-70">
                        {stage.detail}
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>

              {!compact ? (
                <div className="mt-3 grid gap-2 text-xs sm:grid-cols-4">
                  {[
                    ['Historical', passport.metrics.historical_health_score],
                    ['Forward', passport.metrics.forward_health_score],
                    ['Regime', passport.metrics.regime_match_score],
                    ['Drift', passport.metrics.drift_score],
                  ].map(([label, value]) => (
                    <div
                      key={label}
                      className="rounded-lg border border-border/45 bg-[hsl(var(--surface)/0.22)] px-3 py-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-muted-foreground">{label}</span>
                        <span className="font-medium text-foreground">
                          {typeof value === 'number' ? formatPercent(value) : '-'}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              ) : null}
            </div>
          ) : null}

          <div className="mt-3 flex flex-wrap gap-2">
            <div className={statClassName}>
              <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                <Code2 size={12} />
                Compile
              </div>
              <div
                className={cn(
                  'mt-1 inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium',
                  toneClassName[compileTone(snapshot.compile.status)],
                )}
              >
                {snapshot.compile.status}
              </div>
            </div>
            <div className={statClassName}>
              <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                <Gauge size={12} />
                Health
              </div>
              <div
                className={cn(
                  'mt-1 inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium',
                  toneClassName[healthTone(snapshot)],
                )}
              >
                {snapshot.latest_health
                  ? `${formatPercent(snapshot.latest_health.health_score)} ${snapshot.latest_health.monitor_state}`
                  : 'missing'}
              </div>
            </div>
            <div className={statClassName}>
              <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                <Activity size={12} />
                Scan
              </div>
              <div className="mt-1 text-xs font-medium text-foreground">
                {snapshot.latest_optimizer_run
                  ? `${snapshot.latest_optimizer_run.status} / ${formatCount(snapshot.latest_optimizer_run.total_configs)}`
                  : 'no run'}
              </div>
            </div>
            <div className={statClassName}>
              <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                <Bot size={12} />
                Bots
              </div>
              <div className="mt-1 text-xs font-medium text-foreground">
                {snapshot.bots.length} linked / {runningBots} running
              </div>
            </div>
          </div>

          {!compact && snapshot.latest_health ? (
            <div className="mt-3 grid gap-2 text-xs sm:grid-cols-3">
              {[
                ['Short', snapshot.latest_health.short_health],
                ['Mid', snapshot.latest_health.mid_health],
                ['Long', snapshot.latest_health.long_health],
              ].map(([label, value]) => (
                <div key={label} className="rounded-lg border border-border/50 bg-[hsl(var(--surface)/0.28)] px-3 py-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">{label}</span>
                    <span className="font-medium text-foreground">
                      {typeof value === 'number' ? formatPercent(value) : '-'}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          ) : null}

          {reasons.length > 0 ? (
            <div className="mt-3 flex flex-wrap gap-2">
              {reasons.map((reason) => (
                <span
                  key={reason}
                  className="inline-flex min-h-7 max-w-full items-center gap-1.5 truncate rounded-full border border-border/60 bg-[hsl(var(--surface)/0.32)] px-3 py-1 text-[11px] text-muted-foreground sm:max-w-[520px]"
                  title={reason}
                >
                  <AlertTriangle size={12} className="shrink-0" />
                  <span className="truncate">{reason}</span>
                </span>
              ))}
            </div>
          ) : null}

          {!compact && snapshot.latest_optimizer_run?.execution_time_ms ? (
            <div className="mt-2 text-[11px] text-muted-foreground">
              Last scan: {formatElapsed(snapshot.latest_optimizer_run.execution_time_ms)}
            </div>
          ) : null}

          {recentActions.length > 0 ? (
            <div className="mt-3 border-t border-border/45 pt-3">
              <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                {recentActions.map((action) => (
                  <span
                    key={action.id}
                    className={cn(
                      'inline-flex max-w-full items-center gap-1.5 rounded-full border px-2.5 py-1',
                      action.applied
                        ? toneClassName.good
                        : action.outcome === 'failed'
                          ? toneClassName.bad
                          : toneClassName.warn,
                    )}
                    title={action.reason}
                  >
                    <span className="font-semibold">{actionLabel(action.action, action.action)}</span>
                    <span>{actionOutcomeLabel(action.outcome, action.applied)}</span>
                    <span>{formatActionTime(action.created_at)}</span>
                  </span>
                ))}
              </div>
            </div>
          ) : null}
        </>
      ) : null}
    </section>
  )
}
