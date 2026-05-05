import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Eye,
  PlayCircle,
  ShieldCheck,
  XCircle,
  type LucideIcon,
} from 'lucide-react'
import type { OptimizerSchedule } from '../../lib/api'
import { cn } from '../../lib/cn'
import Button from '../../components/ui/Button'
import type {
  AutopilotCandidate,
  AutopilotDecision,
  AutopilotVerificationState,
} from './gridOptimizerAutopilotModel'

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

type GridOptimizerControlCandidateCardProps = {
  candidate: AutopilotCandidate
  onOpenNewSchedule: () => void
  onRunSchedule: (schedule: OptimizerSchedule) => void
  onSelectRun: (runId: string) => void
}

export default function GridOptimizerControlCandidateCard({
  candidate,
  onOpenNewSchedule,
  onRunSchedule,
  onSelectRun,
}: GridOptimizerControlCandidateCardProps) {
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
