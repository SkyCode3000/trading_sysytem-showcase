import { cn } from '../../lib/cn'
import { useI18n } from '../../i18n'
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

const riskModes: AutopilotRiskMode[] = ['balanced', 'conservative', 'opportunistic']

export default function GridOptimizerControlSummary({
  riskMode,
  summary,
  onRiskModeChange,
}: GridOptimizerControlSummaryProps) {
  const { t } = useI18n()
  const nextStep = getNextStep(t, summary)

  return (
    <div className="space-y-3 px-4 py-3">
      <div className="rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.14)] px-3 py-3">
        <div className="text-sm font-semibold text-foreground">{nextStep.title}</div>
        <div className="mt-1 text-xs leading-5 text-muted-foreground">{nextStep.detail}</div>
      </div>

      <div className="grid grid-cols-3 gap-1.5">
        {riskModes.map((mode) => (
          <button
            key={mode}
            type="button"
            onClick={() => onRiskModeChange(mode)}
            className={cn(
              'min-h-8 truncate rounded-lg border px-2 text-[11px] font-medium transition',
              riskMode === mode
                ? 'border-[hsl(var(--primary)/0.3)] bg-[hsl(var(--surface-soft)/0.72)] text-[hsl(var(--primary)/0.96)]'
                : 'border-border/65 bg-[hsl(var(--surface-soft)/0.12)] text-muted-foreground hover:text-foreground',
            )}
          >
            {t(formatRiskModeKey(mode))}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-2">
        <SummaryPill label={t('scan.control.ready')} value={summary.ready} tone="green" />
        <SummaryPill label={t('scan.control.watch')} value={summary.watch} tone="blue" />
        <SummaryPill label={t('scan.control.rejected')} value={summary.rejected} tone="red" />
        <SummaryPill label={t('scan.control.scheduled')} value={summary.scheduled} tone="neutral" />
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

function getNextStep(
  t: ReturnType<typeof useI18n>['t'],
  summary: { ready: number; watch: number; rejected: number; total: number },
) {
  if (summary.total === 0) {
    return {
      title: t('scan.control.startWithOneScan'),
      detail: t('scan.control.startWithOneScanCopy'),
    }
  }
  if (summary.ready > 0) {
    return {
      title: t('scan.control.readyForPaper', { count: summary.ready }),
      detail: t('scan.control.readyForPaperCopy'),
    }
  }
  if (summary.watch > 0) {
    return {
      title: t('scan.control.needMoreEvidence', { count: summary.watch }),
      detail: t('scan.control.needMoreEvidenceCopy'),
    }
  }
  return {
    title: t('scan.control.noLaunchCandidate'),
    detail: t('scan.control.noLaunchCandidateCopy'),
  }
}

function formatRiskModeKey(mode: AutopilotRiskMode) {
  switch (mode) {
    case 'conservative':
      return 'scan.control.risk.conservative'
    case 'opportunistic':
      return 'scan.control.risk.opportunistic'
    case 'balanced':
    default:
      return 'scan.control.risk.balanced'
  }
}
