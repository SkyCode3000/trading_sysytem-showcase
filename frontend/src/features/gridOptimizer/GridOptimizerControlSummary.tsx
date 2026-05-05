import { cn } from '../../lib/cn'
import type { AutopilotRiskMode } from './gridOptimizerAutopilotModel'

type ControlSummary = {
  ready: number
  watch: number
  rejected: number
  scheduled: number
  total: number
}

type GridOptimizerControlSummaryProps = {
  riskMode: AutopilotRiskMode
  summary: ControlSummary
  onRiskModeChange: (riskMode: AutopilotRiskMode) => void
}

const riskModes: Array<{ id: AutopilotRiskMode; label: string }> = [
  { id: 'balanced', label: 'Balanced' },
  { id: 'conservative', label: 'Safer' },
  { id: 'opportunistic', label: 'Aggressive' },
]

export default function GridOptimizerControlSummary({
  riskMode,
  summary,
  onRiskModeChange,
}: GridOptimizerControlSummaryProps) {
  const nextStep = getNextStep(summary)

  return (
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
            onClick={() => onRiskModeChange(mode.id)}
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
