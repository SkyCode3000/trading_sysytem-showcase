import type { OptimizerHealthSnapshotSummary } from '../../lib/api'
import { cn } from '../../lib/cn'
import { useI18n, type TranslationKey } from '../../i18n'
import {
  formatGridOptimizerHealthDateTime,
  formatGridOptimizerHealthList,
  formatGridOptimizerHealthPct,
  formatGridOptimizerHealthRatio,
  formatGridOptimizerHealthRegimeLabel,
  formatGridOptimizerHealthSortBy,
  gridOptimizerHealthStateMeta,
  normalizeGridOptimizerHealthState,
  type GridOptimizerHealthState,
} from './gridOptimizerHealthModel'

const healthStateLabelKeys: Record<GridOptimizerHealthState, TranslationKey> = {
  enabled: 'scan.health.state.enabled',
  reduced: 'scan.health.state.reduced',
  watchlist: 'scan.health.state.watchlist',
  disabled: 'scan.health.state.disabled',
}

interface GridOptimizerHealthSnapshotCardProps {
  snapshot: OptimizerHealthSnapshotSummary
  onSelectRun: (runId: string) => void
}

export default function GridOptimizerHealthSnapshotCard({
  snapshot,
  onSelectRun,
}: GridOptimizerHealthSnapshotCardProps) {
  const { t } = useI18n()
  const state = normalizeGridOptimizerHealthState(snapshot.monitor_state)
  const meta = gridOptimizerHealthStateMeta[state]
  const Icon = meta.icon
  const canOpenRun = Boolean(snapshot.run_id)
  const reasons = snapshot.reasons.length > 0
    ? snapshot.reasons
    : snapshot.transition_reason
      ? [snapshot.transition_reason]
      : []

  return (
    <button
      type="button"
      disabled={!canOpenRun}
      onClick={() => {
        if (snapshot.run_id) onSelectRun(snapshot.run_id)
      }}
      className={cn(
        'w-full rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.14)] p-3 text-left transition',
        canOpenRun && 'hover:border-[hsl(var(--primary)/0.35)] hover:bg-[hsl(var(--surface-soft)/0.22)]',
        !canOpenRun && 'cursor-default',
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="truncate text-sm font-semibold text-foreground">
            {snapshot.name || snapshot.script_id || t('scan.health.snapshot.strategyScope')}
          </div>
          <div className="mt-1 flex flex-wrap gap-x-2 gap-y-1 text-[11px] text-muted-foreground">
            <span>{formatGridOptimizerHealthList(snapshot.symbols, t('scan.health.noSymbols'))}</span>
            <span>{formatGridOptimizerHealthList(snapshot.timeframes, t('scan.health.noTimeframes'))}</span>
            <span>{formatGridOptimizerHealthSortBy(snapshot.sort_by)}</span>
          </div>
        </div>
        <span className={cn('inline-flex min-h-7 flex-shrink-0 items-center gap-1.5 rounded-lg border px-2 text-xs font-medium', meta.badge)}>
          <Icon size={13} />
          {t(healthStateLabelKeys[state])}
        </span>
      </div>

      <div className="mt-3 grid grid-cols-4 gap-2 text-xs">
        <GridOptimizerHealthMetricPill label={t('scan.control.health')} value={formatGridOptimizerHealthPct(snapshot.health_score)} strong />
        <GridOptimizerHealthMetricPill label={t('scan.control.regime')} value={formatGridOptimizerHealthPct(snapshot.regime_score)} />
        <GridOptimizerHealthMetricPill label={t('scan.control.degrade')} value={formatGridOptimizerHealthPct(snapshot.degradation_penalty)} />
        <GridOptimizerHealthMetricPill label={t('scan.health.metric.ratio')} value={formatGridOptimizerHealthRatio(snapshot.stability_ratio)} />
      </div>

      <div className="mt-3 grid grid-cols-3 gap-1.5">
        <GridOptimizerHealthWindowBar label={t('scan.health.window.short')} value={snapshot.short_health} />
        <GridOptimizerHealthWindowBar label={t('scan.health.window.mid')} value={snapshot.mid_health} />
        <GridOptimizerHealthWindowBar label={t('scan.health.window.long')} value={snapshot.long_health} />
      </div>

      {reasons.length > 0 ? (
        <div className="mt-3 space-y-1 text-xs leading-5 text-muted-foreground">
          {reasons.slice(0, 2).map((reason) => (
            <div key={reason} className="truncate">
              {reason}
            </div>
          ))}
        </div>
      ) : null}

      <div className="mt-3 flex items-center justify-between gap-3 text-[11px] text-muted-foreground">
        <span className="truncate">
          {formatGridOptimizerHealthRegimeLabel(snapshot.regime_label, t('scan.health.unknown'))} / {snapshot.execution_mode}
        </span>
        <span>{formatGridOptimizerHealthDateTime(snapshot.created_at)}</span>
      </div>
    </button>
  )
}

function GridOptimizerHealthMetricPill({
  label,
  value,
  strong,
}: {
  label: string
  value: string
  strong?: boolean
}) {
  return (
    <div className="min-w-0 rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.16)] px-2 py-1.5">
      <div className="truncate text-[11px] text-muted-foreground">{label}</div>
      <div className={cn('truncate font-medium', strong ? 'text-foreground' : 'text-foreground/82')}>
        {value}
      </div>
    </div>
  )
}

function GridOptimizerHealthWindowBar({
  label,
  value,
}: {
  label: string
  value?: number | null
}) {
  const pct = typeof value === 'number' && Number.isFinite(value)
    ? Math.max(0, Math.min(100, value * 100))
    : 0

  return (
    <div className="min-w-0">
      <div className="mb-1 flex items-center justify-between gap-1 text-[11px] text-muted-foreground">
        <span className="truncate">{label}</span>
        <span>{formatGridOptimizerHealthPct(value)}</span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-[hsl(var(--surface-soft)/0.24)]">
        <div
          className="h-full rounded-full bg-[hsl(var(--primary)/0.72)]"
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  )
}
