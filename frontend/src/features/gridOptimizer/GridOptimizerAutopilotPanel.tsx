import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Eye,
  Gauge,
  HeartPulse,
  PlayCircle,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  XCircle,
  type LucideIcon,
} from 'lucide-react'
import { useMemo, useState } from 'react'
import type {
  BotResponse,
  OptimizerHealthPolicyActionSummary,
  OptimizerHealthPolicySummary,
  OptimizerHealthSnapshotSummary,
  OptimizerSchedule,
} from '../../lib/api'
import { cn } from '../../lib/cn'
import { Panel, PanelContent, PanelHeader, PanelTitle } from '../../components/ui/Panel'
import Button from '../../components/ui/Button'
import {
  type AutopilotCandidate,
  type AutopilotDecision,
  type AutopilotRiskMode,
  type AutopilotVerificationState,
  buildAutopilotCandidates,
  summarizeAutopilotCandidates,
} from './gridOptimizerAutopilotModel'

interface GridOptimizerAutopilotPanelProps {
  snapshots: OptimizerHealthSnapshotSummary[]
  schedules: OptimizerSchedule[]
  policies: OptimizerHealthPolicySummary[]
  actions: OptimizerHealthPolicyActionSummary[]
  bots: BotResponse[]
  isLoading: boolean
  error: string | null
  onRefresh: () => void
  onOpenNewRun: () => void
  onOpenNewSchedule: () => void
  onOpenDiagnostics?: () => void
  onRunSchedule: (schedule: OptimizerSchedule) => void
  onSelectRun: (runId: string) => void
}

const riskModes: Array<{ id: AutopilotRiskMode; label: string }> = [
  { id: 'balanced', label: 'Balanced' },
  { id: 'conservative', label: 'Safer' },
  { id: 'opportunistic', label: 'Aggressive' },
]

const decisionMeta: Record<AutopilotDecision, { label: string; icon: LucideIcon; className: string }> = {
  ready_paper: {
    label: 'Ready for paper',
    icon: ShieldCheck,
    className: 'border-[hsl(var(--tv-green)/0.34)] bg-[hsl(var(--tv-green)/0.12)] text-[hsl(var(--tv-green))]',
  },
  watch: {
    label: 'Watch',
    icon: Eye,
    className: 'border-sky-400/30 bg-sky-400/10 text-sky-300',
  },
  rejected: {
    label: 'Rejected',
    icon: XCircle,
    className: 'border-[hsl(var(--tv-red)/0.34)] bg-[hsl(var(--tv-red)/0.12)] text-[hsl(var(--tv-red))]',
  },
}

const verificationMeta: Record<AutopilotVerificationState, { label: string; className: string }> = {
  passed: {
    label: 'Exact passed',
    className: 'border-[hsl(var(--tv-green)/0.28)] bg-[hsl(var(--tv-green)/0.1)] text-[hsl(var(--tv-green))]',
  },
  failed: {
    label: 'Exact failed',
    className: 'border-[hsl(var(--tv-red)/0.3)] bg-[hsl(var(--tv-red)/0.1)] text-[hsl(var(--tv-red))]',
  },
  pending: {
    label: 'Exact pending',
    className: 'border-amber-400/30 bg-amber-400/10 text-amber-300',
  },
  not_configured: {
    label: 'Exact not set',
    className: 'border-border/70 bg-[hsl(var(--surface-soft)/0.14)] text-muted-foreground',
  },
}

export default function GridOptimizerAutopilotPanel({
  snapshots,
  schedules,
  policies,
  actions,
  bots,
  isLoading,
  error,
  onRefresh,
  onOpenNewRun,
  onOpenNewSchedule,
  onOpenDiagnostics,
  onRunSchedule,
  onSelectRun,
}: GridOptimizerAutopilotPanelProps) {
  const [riskMode, setRiskMode] = useState<AutopilotRiskMode>('balanced')
  const candidates = useMemo(
    () =>
      buildAutopilotCandidates({
        snapshots,
        schedules,
        policies,
        actions,
        bots,
        riskMode,
      }),
    [actions, bots, policies, riskMode, schedules, snapshots],
  )
  const summary = useMemo(() => summarizeAutopilotCandidates(candidates), [candidates])
  const nextStep = useMemo(() => getNextStep(summary), [summary])

  return (
    <Panel className="flex h-full min-h-0 flex-col border-border/70 bg-[hsl(var(--surface-soft)/0.08)] shadow-none">
      <PanelHeader className="border-b border-border/55 bg-transparent px-0 pb-3 pt-0">
        <div className="flex min-w-0 items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2">
            <Sparkles size={16} className="text-muted-foreground" />
            <PanelTitle className="truncate">Autopilot</PanelTitle>
          </div>
          <div className="flex items-center gap-2">
            {isLoading ? <span className="text-xs text-muted-foreground">Loading...</span> : null}
            {onOpenDiagnostics ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="min-h-9 rounded-[12px] px-3"
                onClick={onOpenDiagnostics}
              >
                <HeartPulse size={14} />
                Diagnostics
              </Button>
            ) : null}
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

      <div className="space-y-3 px-4 py-3">
        <div className="rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.14)] px-3 py-3">
          <div className="text-sm font-semibold text-foreground">{nextStep.title}</div>
          <div className="mt-1 text-xs leading-5 text-muted-foreground">{nextStep.detail}</div>
        </div>

        <div className="grid grid-cols-3 gap-1.5">
          {riskModes.map((mode) => (
            <button
              key={mode.id}
              type="button"
              onClick={() => setRiskMode(mode.id)}
              className={cn(
                'min-h-8 truncate rounded-lg border px-2 text-[11px] font-medium transition',
                riskMode === mode.id
                  ? 'border-[hsl(var(--primary)/0.3)] bg-[hsl(var(--surface-soft)/0.72)] text-[hsl(var(--primary)/0.96)]'
                  : 'border-border/65 bg-[hsl(var(--surface-soft)/0.12)] text-muted-foreground hover:text-foreground',
              )}
            >
              {mode.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-2">
          <SummaryPill label="Ready" value={summary.ready} tone="green" />
          <SummaryPill label="Watch" value={summary.watch} tone="blue" />
          <SummaryPill label="Rejected" value={summary.rejected} tone="red" />
          <SummaryPill label="Scheduled" value={summary.scheduled} tone="neutral" />
        </div>
      </div>

      {candidates.length === 0 ? (
        <PanelContent className="flex min-h-[240px] items-center justify-center text-center">
          <div className="max-w-xs">
            <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.22)] text-muted-foreground">
              <Sparkles size={16} />
            </div>
            <div className="mt-3 text-sm font-semibold text-foreground">No candidates yet</div>
            <div className="mt-1.5 text-xs leading-5 text-muted-foreground">
              Run CPU Adaptive with health diagnostics, then Autopilot will rank launch candidates here.
            </div>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="mt-3 min-h-9 rounded-[12px] px-3"
              onClick={onOpenNewRun}
            >
              <Gauge size={14} />
              New scan
            </Button>
          </div>
        </PanelContent>
      ) : (
        <div className="flex-1 min-h-0 space-y-2 overflow-auto px-4 pb-4">
          {candidates.map((candidate) => (
            <AutopilotCandidateCard
              key={candidate.snapshot.scope_key}
              candidate={candidate}
              onOpenNewSchedule={onOpenNewSchedule}
              onRunSchedule={onRunSchedule}
              onSelectRun={onSelectRun}
            />
          ))}
        </div>
      )}
    </Panel>
  )
}

function AutopilotCandidateCard({
  candidate,
  onOpenNewSchedule,
  onRunSchedule,
  onSelectRun,
}: {
  candidate: AutopilotCandidate
  onOpenNewSchedule: () => void
  onRunSchedule: (schedule: OptimizerSchedule) => void
  onSelectRun: (runId: string) => void
}) {
  const { snapshot, schedule } = candidate
  const meta = decisionMeta[candidate.decision]
  const Icon = meta.icon
  const verification = verificationMeta[candidate.verification]
  const canOpenRun = Boolean(snapshot.run_id)
  const primaryAction = schedule
    ? {
        label: candidate.decision === 'ready_paper' ? 'Run guarded check' : 'Rescan',
        icon: PlayCircle,
        onClick: () => onRunSchedule(schedule),
      }
    : {
        label: 'Create schedule',
        icon: CalendarClock,
        onClick: onOpenNewSchedule,
      }
  const PrimaryIcon = primaryAction.icon

  return (
    <div className="rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.14)] p-3">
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
        <span className={cn('inline-flex min-h-7 flex-shrink-0 items-center gap-1.5 rounded-lg border px-2 text-xs font-medium', meta.className)}>
          <Icon size={13} />
          {meta.label}
        </span>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
        <MetricPill label="Health" value={formatPct(snapshot.health_score)} strong />
        <MetricPill label="Regime" value={formatPct(snapshot.regime_score)} />
        <MetricPill label="Degrade" value={formatPct(snapshot.degradation_penalty)} />
        <MetricPill label="Fragility" value={formatPct(snapshot.fragility_penalty)} />
      </div>

      <div className="mt-3 flex flex-wrap gap-1.5">
        <span className={cn('inline-flex min-h-7 items-center rounded-lg border px-2 text-[11px] font-medium', verification.className)}>
          {verification.label}
        </span>
        {candidate.policy ? (
          <span className="inline-flex min-h-7 items-center rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.14)] px-2 text-[11px] text-muted-foreground">
            {candidate.policy.action_mode === 'auto_control' ? 'Auto-control' : 'Observe'}
          </span>
        ) : null}
        {candidate.bot ? (
          <span className="inline-flex min-h-7 items-center rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.14)] px-2 text-[11px] text-muted-foreground">
            Bot {candidate.bot.status}
          </span>
        ) : null}
      </div>

      <div className="mt-3 space-y-1.5">
        {candidate.reasons.slice(0, 3).map((reason) => (
          <div key={reason} className="flex gap-2 text-xs leading-5 text-muted-foreground">
            {candidate.decision === 'rejected' ? (
              <AlertTriangle size={13} className="mt-1 flex-shrink-0 text-[hsl(var(--tv-red))]" />
            ) : (
              <CheckCircle2 size={13} className="mt-1 flex-shrink-0 text-muted-foreground" />
            )}
            <span className="min-w-0">{reason}</span>
          </div>
        ))}
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0 text-[11px] text-muted-foreground">
          <span className="truncate">
            {formatRegimeLabel(snapshot.regime_label)} / {formatDateTime(snapshot.created_at)}
          </span>
        </div>
        <div className="flex flex-wrap gap-2">
          {canOpenRun ? (
            <Button
              type="button"
              variant="ghost"
              size="xs"
              className="min-h-8 rounded-[10px] px-2.5"
              onClick={() => {
                if (snapshot.run_id) onSelectRun(snapshot.run_id)
              }}
            >
              Open run
            </Button>
          ) : null}
          <Button
            type="button"
            variant={candidate.decision === 'ready_paper' ? 'secondary' : 'ghost'}
            size="xs"
            className="min-h-8 rounded-[10px] px-2.5"
            onClick={primaryAction.onClick}
          >
            <PrimaryIcon size={13} />
            {primaryAction.label}
          </Button>
        </div>
      </div>
    </div>
  )
}

function SummaryPill({
  label,
  value,
  tone,
}: {
  label: string
  value: number
  tone: 'green' | 'blue' | 'red' | 'neutral'
}) {
  const toneClass = {
    green: 'border-[hsl(var(--tv-green)/0.3)] bg-[hsl(var(--tv-green)/0.1)] text-[hsl(var(--tv-green))]',
    blue: 'border-sky-400/30 bg-sky-400/10 text-sky-300',
    red: 'border-[hsl(var(--tv-red)/0.3)] bg-[hsl(var(--tv-red)/0.1)] text-[hsl(var(--tv-red))]',
    neutral: 'border-border/70 bg-[hsl(var(--surface-soft)/0.14)] text-muted-foreground',
  }[tone]

  return (
    <div className={cn('min-w-0 rounded-lg border px-2 py-2 text-center text-xs', toneClass)}>
      <div className="text-sm font-semibold leading-5">{value}</div>
      <div className="truncate opacity-90">{label}</div>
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

const formatPct = (value?: number | null) =>
  typeof value === 'number' && Number.isFinite(value) ? `${(value * 100).toFixed(0)}%` : '--'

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

function getNextStep(summary: { ready: number; watch: number; rejected: number; total: number }) {
  if (summary.total === 0) {
    return {
      title: 'Start with one scan',
      detail: 'Pick a strategy, run CPU Adaptive, then come back here for the launch decision.',
    }
  }
  if (summary.ready > 0) {
    return {
      title: `${summary.ready} ready for paper`,
      detail: 'Run the guarded check on the best candidate before starting a paper bot.',
    }
  }
  if (summary.watch > 0) {
    return {
      title: `${summary.watch} need more evidence`,
      detail: 'Create a schedule or rescan until health, regime and exact verification line up.',
    }
  }
  return {
    title: 'No launch candidate',
    detail: 'Adjust the strategy or parameter space before spending time on automation.',
  }
}
