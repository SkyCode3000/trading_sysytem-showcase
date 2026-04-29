import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  HeartPulse,
  RefreshCw,
  ShieldAlert,
  type LucideIcon,
} from 'lucide-react'
import { useMemo } from 'react'
import type { OptimizerHealthSnapshotSummary } from '../../lib/api'
import { cn } from '../../lib/cn'
import { Panel, PanelContent, PanelHeader, PanelTitle } from '../../components/ui/Panel'
import Button from '../../components/ui/Button'

interface GridOptimizerHealthPanelProps {
  snapshots: OptimizerHealthSnapshotSummary[]
  isLoading: boolean
  error: string | null
  onRefresh: () => void
  onSelectRun: (runId: string) => void
}

type HealthState = 'enabled' | 'reduced' | 'watchlist' | 'disabled'

const normalizeState = (value?: string | null): HealthState => {
  if (value === 'enabled' || value === 'reduced' || value === 'watchlist' || value === 'disabled') {
    return value
  }
  return 'watchlist'
}

const stateMeta: Record<HealthState, { label: string; badge: string; icon: LucideIcon }> = {
  enabled: {
    label: 'Enabled',
    badge: 'border-[hsl(var(--tv-green)/0.32)] bg-[hsl(var(--tv-green)/0.12)] text-[hsl(var(--tv-green))]',
    icon: CheckCircle2,
  },
  reduced: {
    label: 'Reduced',
    badge: 'border-amber-400/30 bg-amber-400/10 text-amber-300',
    icon: Activity,
  },
  watchlist: {
    label: 'Watchlist',
    badge: 'border-sky-400/30 bg-sky-400/10 text-sky-300',
    icon: ShieldAlert,
  },
  disabled: {
    label: 'Disabled',
    badge: 'border-[hsl(var(--tv-red)/0.34)] bg-[hsl(var(--tv-red)/0.12)] text-[hsl(var(--tv-red))]',
    icon: AlertTriangle,
  },
}

const formatPct = (value?: number | null) =>
  typeof value === 'number' && Number.isFinite(value) ? `${(value * 100).toFixed(0)}%` : '--'

const formatRatio = (value?: number | null) =>
  typeof value === 'number' && Number.isFinite(value) ? value.toFixed(2) : '--'

const formatList = (items: string[], emptyLabel: string) => {
  if (items.length === 0) return emptyLabel
  if (items.length <= 2) return items.join(', ')
  return `${items.slice(0, 2).join(', ')} +${items.length - 2}`
}

const formatSortBy = (value: string) =>
  (value || 'net_profit')
    .split('_')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ')

const formatDateTime = (value: number) =>
  new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value))

export default function GridOptimizerHealthPanel({
  snapshots,
  isLoading,
  error,
  onRefresh,
  onSelectRun,
}: GridOptimizerHealthPanelProps) {
  const currentSnapshots = useMemo(() => {
    const seen = new Set<string>()
    const current: OptimizerHealthSnapshotSummary[] = []
    for (const snapshot of snapshots) {
      if (seen.has(snapshot.scope_key)) continue
      seen.add(snapshot.scope_key)
      current.push(snapshot)
    }
    return current
  }, [snapshots])

  const stateCounts = useMemo(
    () =>
      currentSnapshots.reduce(
        (acc, snapshot) => {
          acc[normalizeState(snapshot.monitor_state)] += 1
          return acc
        },
        { enabled: 0, reduced: 0, watchlist: 0, disabled: 0 } satisfies Record<HealthState, number>,
      ),
    [currentSnapshots],
  )

  return (
    <Panel className="flex h-full min-h-0 flex-col border-border/70 bg-[hsl(var(--surface-soft)/0.08)] shadow-none">
      <PanelHeader className="border-b border-border/55 bg-transparent px-0 pb-3 pt-0">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <HeartPulse size={16} className="text-muted-foreground" />
            <PanelTitle>Health Monitor</PanelTitle>
          </div>
          <div className="flex items-center gap-2">
            {isLoading ? <span className="text-xs text-muted-foreground">Loading...</span> : null}
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="min-h-9 rounded-[12px] px-3"
              onClick={onRefresh}
            >
              <RefreshCw size={14} />
              Refresh
            </Button>
          </div>
        </div>
      </PanelHeader>

      {error ? (
        <div className="border-b border-[hsl(var(--tv-red)/0.25)] bg-[hsl(var(--tv-red)/0.1)] px-4 py-3 text-sm text-[hsl(var(--tv-red))]">
          {error}
        </div>
      ) : null}

      <div className="grid grid-cols-4 gap-2 px-4 py-3">
        {(['enabled', 'reduced', 'watchlist', 'disabled'] as const).map((state) => {
          const meta = stateMeta[state]
          return (
            <div
              key={state}
              className={cn(
                'min-w-0 rounded-lg border px-2 py-2 text-center text-xs',
                meta.badge,
              )}
            >
              <div className="text-sm font-semibold leading-5">{stateCounts[state]}</div>
              <div className="truncate opacity-90">{meta.label}</div>
            </div>
          )
        })}
      </div>

      {currentSnapshots.length === 0 ? (
        <PanelContent className="flex min-h-[220px] items-center justify-center text-center">
          <div className="max-w-xs">
            <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.22)] text-muted-foreground">
              <HeartPulse size={16} />
            </div>
            <div className="mt-3 text-sm font-semibold text-foreground">No health snapshots</div>
            <div className="mt-1.5 text-xs leading-5 text-muted-foreground">
              Completed CPU Adaptive runs with strategy health diagnostics will appear here.
            </div>
          </div>
        </PanelContent>
      ) : (
        <div className="flex-1 min-h-0 space-y-2 overflow-auto px-4 pb-4">
          {currentSnapshots.map((snapshot) => (
            <HealthSnapshotCard
              key={snapshot.scope_key}
              snapshot={snapshot}
              onSelectRun={onSelectRun}
            />
          ))}
        </div>
      )}
    </Panel>
  )
}

function HealthSnapshotCard({
  snapshot,
  onSelectRun,
}: {
  snapshot: OptimizerHealthSnapshotSummary
  onSelectRun: (runId: string) => void
}) {
  const state = normalizeState(snapshot.monitor_state)
  const meta = stateMeta[state]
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
            {snapshot.name || snapshot.script_id || 'Strategy scope'}
          </div>
          <div className="mt-1 flex flex-wrap gap-x-2 gap-y-1 text-[11px] text-muted-foreground">
            <span>{formatList(snapshot.symbols, 'No symbols')}</span>
            <span>{formatList(snapshot.timeframes, 'No timeframes')}</span>
            <span>{formatSortBy(snapshot.sort_by)}</span>
          </div>
        </div>
        <span className={cn('inline-flex min-h-7 flex-shrink-0 items-center gap-1.5 rounded-lg border px-2 text-xs font-medium', meta.badge)}>
          <Icon size={13} />
          {meta.label}
        </span>
      </div>

      <div className="mt-3 grid grid-cols-3 gap-2 text-xs">
        <MetricPill label="Health" value={formatPct(snapshot.health_score)} strong />
        <MetricPill label="Degrade" value={formatPct(snapshot.degradation_penalty)} />
        <MetricPill label="Ratio" value={formatRatio(snapshot.stability_ratio)} />
      </div>

      <div className="mt-3 grid grid-cols-3 gap-1.5">
        <WindowBar label="Short" value={snapshot.short_health} />
        <WindowBar label="Mid" value={snapshot.mid_health} />
        <WindowBar label="Long" value={snapshot.long_health} />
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
        <span>{snapshot.execution_mode}</span>
        <span>{formatDateTime(snapshot.created_at)}</span>
      </div>
    </button>
  )
}

function MetricPill({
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

function WindowBar({ label, value }: { label: string; value?: number | null }) {
  const pct = typeof value === 'number' && Number.isFinite(value)
    ? Math.max(0, Math.min(100, value * 100))
    : 0

  return (
    <div className="min-w-0">
      <div className="mb-1 flex items-center justify-between gap-1 text-[11px] text-muted-foreground">
        <span className="truncate">{label}</span>
        <span>{formatPct(value)}</span>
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
