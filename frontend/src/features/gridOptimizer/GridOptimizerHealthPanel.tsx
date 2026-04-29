import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  HeartPulse,
  RefreshCw,
  ShieldAlert,
  type LucideIcon,
} from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import type {
  BotResponse,
  OptimizerHealthPolicyActionMode,
  OptimizerHealthPolicyActionSummary,
  OptimizerHealthPolicySummary,
  OptimizerHealthPolicyUpsertRequest,
  OptimizerHealthSnapshotSummary,
  OptimizerSchedule,
} from '../../lib/api'
import { cn } from '../../lib/cn'
import { Panel, PanelContent, PanelHeader, PanelTitle } from '../../components/ui/Panel'
import Button from '../../components/ui/Button'

interface GridOptimizerHealthPanelProps {
  snapshots: OptimizerHealthSnapshotSummary[]
  policies: OptimizerHealthPolicySummary[]
  actions: OptimizerHealthPolicyActionSummary[]
  schedules: OptimizerSchedule[]
  bots: BotResponse[]
  isLoading: boolean
  isSavingPolicy: boolean
  error: string | null
  onRefresh: () => void
  onSavePolicy: (request: OptimizerHealthPolicyUpsertRequest) => Promise<OptimizerHealthPolicySummary | null>
  onBackToAutopilot?: () => void
  onRunSchedule: (schedule: OptimizerSchedule) => void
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

const formatRegimeLabel = (value?: string | null) =>
  value
    ? value
        .split('_')
        .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
        .join(' ')
    : 'Unknown'

const formatDateTime = (value: number) =>
  new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value))

export default function GridOptimizerHealthPanel({
  snapshots,
  policies,
  actions,
  schedules,
  bots,
  isLoading,
  isSavingPolicy,
  error,
  onRefresh,
  onSavePolicy,
  onBackToAutopilot,
  onRunSchedule,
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
            {onBackToAutopilot ? (
              <Button
                type="button"
                variant="ghost"
                size="xs"
                className="min-h-8 rounded-[10px] px-2.5"
                onClick={onBackToAutopilot}
              >
                <ArrowLeft size={13} />
                Control
              </Button>
            ) : null}
            <HeartPulse size={16} className="text-muted-foreground" />
            <PanelTitle>{onBackToAutopilot ? 'Diagnostics' : 'Health Monitor'}</PanelTitle>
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
      <div className="border-t border-border/55 px-4 pb-4 pt-3">
        <div className="mb-2 flex items-center justify-between gap-3">
          <div>
            <div className="text-sm font-semibold text-foreground">Automation policies</div>
            <div className="text-xs text-muted-foreground">Scheduled CPU Adaptive rescans can observe or control linked bots.</div>
          </div>
        </div>
        {schedules.length === 0 ? (
          <div className="rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.12)] px-3 py-3 text-xs leading-5 text-muted-foreground">
            Create an optimizer schedule with CPU Adaptive to turn it into a recurring health rescan campaign.
          </div>
        ) : (
          <div className="space-y-2">
            {schedules.slice(0, 6).map((schedule) => (
              <AutomationPolicyCard
                key={schedule.id}
                schedule={schedule}
                policy={policies.find((item) => item.schedule_id === schedule.id) ?? null}
                latestAction={actions.find((item) => item.schedule_id === schedule.id) ?? null}
                bots={bots.filter((bot) => !schedule.script_id || bot.script_id === schedule.script_id)}
                isSaving={isSavingPolicy}
                onSavePolicy={onSavePolicy}
                onRunSchedule={onRunSchedule}
              />
            ))}
          </div>
        )}
      </div>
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

      <div className="mt-3 grid grid-cols-4 gap-2 text-xs">
        <MetricPill label="Health" value={formatPct(snapshot.health_score)} strong />
        <MetricPill label="Regime" value={formatPct(snapshot.regime_score)} />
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
        <span className="truncate">
          {formatRegimeLabel(snapshot.regime_label)} / {snapshot.execution_mode}
        </span>
        <span>{formatDateTime(snapshot.created_at)}</span>
      </div>
    </button>
  )
}

function AutomationPolicyCard({
  schedule,
  policy,
  latestAction,
  bots,
  isSaving,
  onSavePolicy,
  onRunSchedule,
}: {
  schedule: OptimizerSchedule
  policy: OptimizerHealthPolicySummary | null
  latestAction: OptimizerHealthPolicyActionSummary | null
  bots: BotResponse[]
  isSaving: boolean
  onSavePolicy: (request: OptimizerHealthPolicyUpsertRequest) => Promise<OptimizerHealthPolicySummary | null>
  onRunSchedule: (schedule: OptimizerSchedule) => void
}) {
  const [enabled, setEnabled] = useState(policy?.enabled ?? true)
  const [mode, setMode] = useState<OptimizerHealthPolicyActionMode>(
    policy?.action_mode === 'auto_control' || policy?.action_mode === 'notify'
      ? policy.action_mode
      : 'observe',
  )
  const [botId, setBotId] = useState(policy?.bot_id ?? '')
  const [closePosition, setClosePosition] = useState(policy?.close_position_on_disable ?? false)
  const [minRegimeScore, setMinRegimeScore] = useState(policy?.min_regime_score ?? 0.55)

  useEffect(() => {
    setEnabled(policy?.enabled ?? true)
    setMode(
      policy?.action_mode === 'auto_control' || policy?.action_mode === 'notify'
        ? policy.action_mode
        : 'observe',
    )
    setBotId(policy?.bot_id ?? '')
    setClosePosition(policy?.close_position_on_disable ?? false)
    setMinRegimeScore(policy?.min_regime_score ?? 0.55)
  }, [
    policy?.action_mode,
    policy?.bot_id,
    policy?.close_position_on_disable,
    policy?.enabled,
    policy?.id,
    policy?.min_regime_score,
    policy?.updated_at,
  ])

  const botLabel = (bot: BotResponse) => `${bot.symbol} ${bot.timeframe} (${bot.status})`
  const canAutoControl = mode !== 'auto_control' || botId.length > 0

  const handleSave = () => {
    if (!canAutoControl) return
    void onSavePolicy({
      schedule_id: schedule.id,
      bot_id: botId || null,
      enabled,
      action_mode: mode,
      start_threshold: policy?.start_threshold ?? 0.76,
      stop_threshold: policy?.stop_threshold ?? 0.45,
      max_degradation: policy?.max_degradation ?? 0.25,
      cooldown_minutes: policy?.cooldown_minutes ?? 60,
      close_position_on_disable: closePosition,
      min_verification_score_ratio: policy?.min_verification_score_ratio ?? 0.9,
      min_verification_trades: policy?.min_verification_trades ?? 1,
      min_regime_score: minRegimeScore,
    })
  }

  return (
    <div className="rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.12)] px-3 py-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="truncate text-sm font-medium text-foreground">{schedule.name}</div>
          <div className="mt-1 flex flex-wrap gap-x-2 gap-y-1 text-[11px] text-muted-foreground">
            <span>{schedule.enabled ? 'Scheduled' : 'Paused'}</span>
            <span>{formatList(schedule.request_summary.symbols, 'No symbols')}</span>
            <span>{formatList(schedule.request_summary.timeframes, 'No timeframes')}</span>
          </div>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="min-h-8 flex-shrink-0 rounded-[10px] px-2.5 text-xs"
          onClick={() => onRunSchedule(schedule)}
        >
          Rescan
        </Button>
      </div>

      <div className="mt-3 grid gap-2">
        <label className="flex items-center gap-2 text-xs text-muted-foreground">
          <input
            type="checkbox"
            checked={enabled}
            onChange={(event) => setEnabled(event.target.checked)}
            className="h-4 w-4 rounded border-border bg-transparent"
          />
          Policy enabled
        </label>

        <div className="grid gap-2 sm:grid-cols-2">
          <select
            value={mode}
            onChange={(event) => setMode(event.target.value as OptimizerHealthPolicyActionMode)}
            className="h-9 rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.18)] px-2 text-xs text-foreground"
          >
            <option value="observe">Observe</option>
            <option value="notify">Notify</option>
            <option value="auto_control">Auto-control bot</option>
          </select>

          <select
            value={botId}
            onChange={(event) => setBotId(event.target.value)}
            className="h-9 rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.18)] px-2 text-xs text-foreground"
          >
            <option value="">No linked bot</option>
            {bots.map((bot) => (
              <option key={bot.id} value={bot.id}>
                {botLabel(bot)}
              </option>
            ))}
          </select>
        </div>

        <label className="flex items-center gap-2 text-xs text-muted-foreground">
          <input
            type="checkbox"
            checked={closePosition}
            onChange={(event) => setClosePosition(event.target.checked)}
            className="h-4 w-4 rounded border-border bg-transparent"
          />
          Close position before auto-stop
        </label>
        <label className="grid gap-1 text-xs text-muted-foreground">
          Regime gate
          <input
            type="number"
            min={0}
            max={1}
            step={0.05}
            value={minRegimeScore}
            onChange={(event) => {
              const value = Number(event.target.value)
              setMinRegimeScore(Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0.55)
            }}
            className="h-9 rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.18)] px-2 text-xs text-foreground"
          />
        </label>
        {mode === 'auto_control' ? (
          <div className="rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.12)] px-2.5 py-2 text-xs leading-5 text-muted-foreground">
            Exact CPU pre-start verification is mandatory. Start requires score ratio at least{' '}
            {formatRatio(policy?.min_verification_score_ratio ?? 0.9)} and at least{' '}
            {policy?.min_verification_trades ?? 1} trade. Regime fit must be at least{' '}
            {formatPct(minRegimeScore)}.
          </div>
        ) : null}
      </div>

      {mode === 'auto_control' && !canAutoControl ? (
        <div className="mt-2 rounded-lg border border-amber-400/30 bg-amber-400/10 px-2.5 py-2 text-xs text-amber-300">
          Link a bot before enabling auto-control.
        </div>
      ) : null}

      <div className="mt-3 flex items-center justify-between gap-3">
        <div className="min-w-0 text-[11px] leading-5 text-muted-foreground">
          {latestAction ? (
            <div className="truncate">
              {latestAction.applied ? 'Applied' : 'Logged'} {latestAction.action}: {latestAction.reason}
            </div>
          ) : policy?.last_action ? (
            <div className="truncate">Last action: {policy.last_action}</div>
          ) : (
            <div className="truncate">No policy action yet</div>
          )}
        </div>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          className="min-h-8 flex-shrink-0 rounded-[10px] px-3 text-xs"
          disabled={isSaving || !canAutoControl}
          onClick={handleSave}
        >
          Save
        </Button>
      </div>
    </div>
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
