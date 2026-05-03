import {
  Activity,
  AlertTriangle,
  Bot,
  Code2,
  Gauge,
  RefreshCw,
} from 'lucide-react'
import type { StrategyControlSnapshot } from '../../../lib/api'
import { cn } from '../../../lib/cn'
import type { SavedScriptListItem } from '../../../lib/scriptCatalog'
import {
  decisionTone,
  formatCount,
  formatPercent,
  passportTone,
  riskTone,
  stageTone,
  toneClassName,
  type StrategyHubTone,
} from './strategyHubModel'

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
  script,
  snapshot,
}: {
  active: boolean
  error?: string
  onOpen: () => void
  onOpenBots: () => void
  onOpenScan: () => void
  onOpenStudio: () => void
  script: SavedScriptListItem
  snapshot?: StrategyControlSnapshot
}) {
  const passport = snapshot?.passport
  const decision = snapshot?.decision
  const latestRun = snapshot?.latest_optimizer_run
  const runningBots = snapshot?.bots.filter((bot) => bot.status === 'running').length ?? 0
  const activeTone = passport ? passportTone(passport.readiness_state) : decisionTone(decision?.state)

  return (
    <div
      className={cn(
        'rounded-lg border transition',
        active
          ? 'border-[hsl(var(--primary)/0.34)] bg-[hsl(var(--surface-soft)/0.48)] shadow-[0_12px_26px_hsl(var(--shadow)/0.16)]'
          : 'border-border/65 bg-[hsl(var(--surface-soft)/0.14)] hover:border-[hsl(var(--primary)/0.18)] hover:bg-[hsl(var(--surface-soft)/0.24)]',
      )}
    >
      <button
        type="button"
        onClick={onOpen}
        className="flex w-full items-start justify-between gap-3 px-3 py-3 text-left"
      >
        <span className="min-w-0">
          <span className="block truncate text-sm font-semibold text-foreground">{script.name}</span>
          <span className="mt-2 flex flex-wrap gap-1.5">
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
          </span>
        </span>
        <span className="shrink-0 text-right">
          <span className="block text-sm font-semibold text-foreground">
            {formatPercent(passport?.trust_score)}
          </span>
          <span className="mt-1 block text-[10px] uppercase tracking-[0.12em] text-muted-foreground">
            Trust
          </span>
        </span>
      </button>

      <div className="grid grid-cols-3 gap-1 border-t border-border/45 px-3 py-2 text-[11px] text-muted-foreground">
        <div className="truncate">
          Scan <span className="text-foreground">{latestRun?.status ?? '-'}</span>
        </div>
        <div className="truncate">
          Jobs <span className="text-foreground">{formatCount(latestRun?.total_configs)}</span>
        </div>
        <div className="truncate">
          Bots <span className="text-foreground">{runningBots}/{snapshot?.bots.length ?? 0}</span>
        </div>
      </div>

      {error ? (
        <div className="border-t border-[hsl(var(--tv-red)/0.24)] px-3 py-2 text-[11px] text-destructive">
          {error}
        </div>
      ) : null}

      <div className="flex items-center justify-between gap-2 border-t border-border/45 px-3 py-2">
        <button
          type="button"
          onClick={onOpenStudio}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground transition hover:text-foreground"
        >
          <Code2 size={12} />
          Studio
        </button>
        <button
          type="button"
          onClick={onOpenScan}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground transition hover:text-foreground"
        >
          <Gauge size={12} />
          Scan
        </button>
        <button
          type="button"
          onClick={onOpenBots}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground transition hover:text-foreground"
        >
          <Bot size={12} />
          Bots
        </button>
      </div>
    </div>
  )
}

export function PassportDetail({ snapshot }: { snapshot?: StrategyControlSnapshot | null }) {
  if (!snapshot) {
    return (
      <section className="shell-panel rounded-lg px-5 py-4">
        <div className="flex items-center gap-3 text-sm text-muted-foreground">
          <RefreshCw size={15} className="animate-spin" />
          Loading passport detail...
        </div>
      </section>
    )
  }

  const passport = snapshot.passport
  const reasons = [
    ...passport.blockers,
    ...passport.warnings,
    ...(snapshot.latest_health?.reasons ?? []),
  ].slice(0, 5)

  return (
    <section className="shell-panel rounded-lg px-5 py-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="section-kicker">Passport Timeline</div>
          <h3 className="mt-1 text-base font-semibold text-foreground">
            Historical to live readiness
          </h3>
        </div>
        <div className="flex flex-wrap gap-2">
          <span
            className={cn(
              'rounded-full border px-3 py-1 text-xs font-medium',
              toneClassName[passportTone(passport.readiness_state)],
            )}
          >
            {passport.readiness_label}
          </span>
          <span
            className={cn(
              'rounded-full border px-3 py-1 text-xs font-medium capitalize',
              toneClassName[riskTone(passport.risk_level)],
            )}
          >
            {passport.risk_level} risk
          </span>
        </div>
      </div>

      <div className="mt-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-5">
        {passport.stages.slice(0, 5).map((stage) => (
          <div
            key={stage.id}
            className={cn(
              'min-h-[92px] rounded-lg border px-3 py-3',
              toneClassName[stageTone(stage.status)],
            )}
            title={stage.detail}
          >
            <div className="truncate text-sm font-semibold">{stage.label}</div>
            <div className="mt-1 text-[11px] font-medium uppercase tracking-[0.12em] opacity-75">
              {stage.status}
            </div>
            <div className="mt-2 line-clamp-2 text-[11px] leading-4 opacity-78">
              {stage.detail}
            </div>
          </div>
        ))}
      </div>

      <div className="mt-4 grid gap-2 sm:grid-cols-4">
        <PassportMetric label="Historical" value={passport.metrics.historical_health_score} />
        <PassportMetric label="Forward" value={passport.metrics.forward_health_score} />
        <PassportMetric label="Regime" value={passport.metrics.regime_match_score} />
        <PassportMetric label="Drift" value={passport.metrics.drift_score} />
      </div>

      {reasons.length > 0 ? (
        <div className="mt-4 flex flex-wrap gap-2">
          {reasons.map((reason) => (
            <span
              key={reason}
              className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-border/60 bg-[hsl(var(--surface-soft)/0.28)] px-3 py-1.5 text-[11px] text-muted-foreground"
              title={reason}
            >
              <AlertTriangle size={12} className="shrink-0" />
              <span className="truncate">{reason}</span>
            </span>
          ))}
        </div>
      ) : null}

      <div className="mt-4 grid gap-2 text-xs sm:grid-cols-3">
        <div className="rounded-lg border border-border/55 bg-[hsl(var(--surface-soft)/0.18)] px-3 py-2">
          <div className="flex items-center gap-1.5 text-muted-foreground">
            <Activity size={12} />
            Latest scan
          </div>
          <div className="mt-1 font-medium text-foreground">
            {snapshot.latest_optimizer_run
              ? `${snapshot.latest_optimizer_run.status} / ${formatCount(snapshot.latest_optimizer_run.total_configs)}`
              : 'missing'}
          </div>
        </div>
        <div className="rounded-lg border border-border/55 bg-[hsl(var(--surface-soft)/0.18)] px-3 py-2">
          <div className="flex items-center gap-1.5 text-muted-foreground">
            <Gauge size={12} />
            Health
          </div>
          <div className="mt-1 font-medium text-foreground">
            {snapshot.latest_health
              ? `${formatPercent(snapshot.latest_health.health_score)} ${snapshot.latest_health.monitor_state}`
              : 'missing'}
          </div>
        </div>
        <div className="rounded-lg border border-border/55 bg-[hsl(var(--surface-soft)/0.18)] px-3 py-2">
          <div className="flex items-center gap-1.5 text-muted-foreground">
            <Bot size={12} />
            Bots
          </div>
          <div className="mt-1 font-medium text-foreground">
            {snapshot.bots.length} linked / {passport.metrics.running_bots} running
          </div>
        </div>
      </div>
    </section>
  )
}

function PassportMetric({ label, value }: { label: string; value?: number | null }) {
  return (
    <div className="rounded-lg border border-border/50 bg-[hsl(var(--surface-soft)/0.18)] px-3 py-2">
      <div className="text-[11px] text-muted-foreground">{label}</div>
      <div className="mt-1 text-sm font-semibold text-foreground">{formatPercent(value)}</div>
    </div>
  )
}
