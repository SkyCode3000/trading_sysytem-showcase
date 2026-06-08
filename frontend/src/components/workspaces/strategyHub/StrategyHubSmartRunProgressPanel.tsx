import { CheckCircle2, Loader2 } from 'lucide-react'
import type { StrategyPassportEvidenceSummary } from '../../../lib/api'
import { cn } from '../../../lib/cn'
import { formatPercent } from './strategyHubModel'
import { progressPct } from './strategySmartProgress'

export type StrategyHubSmartRunState = {
  isRunning: boolean
  status?: string
  label?: string
  message?: string
  detail?: string
  error?: string
  progress?: number
  timeline?: StrategyHubSmartRunTimelineItem[]
}

export type StrategyHubSmartRunTimelineItem = {
  id?: string
  status?: string
  stageLabel?: string
  message?: string
  detail?: string
  progress?: number
  createdAt?: number
}

export function StrategyHubSmartRunProgressPanel({
  canRunSmartCheck,
  effectiveSmartRunStatus,
  evidence,
  followupButtonLabel,
  onSmartRun,
  progressLabel,
  progressMessage,
  progressParts,
  smartRun,
  smartRunProgress,
  timelineItems,
}: {
  canRunSmartCheck: boolean
  effectiveSmartRunStatus?: string
  evidence?: StrategyPassportEvidenceSummary
  followupButtonLabel: string
  onSmartRun: () => void
  progressLabel: string
  progressMessage?: string | null
  progressParts: string[]
  smartRun?: StrategyHubSmartRunState
  smartRunProgress?: number
  timelineItems: StrategyHubSmartRunTimelineItem[]
}) {
  return (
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
            <StrategyHubSmartRunTimeline items={timelineItems} />
          ) : null}
          {evidence ? (
            <StrategyHubEvidenceBadges evidence={evidence} />
          ) : null}
        </div>
      ) : null}
    </div>
  )
}

function StrategyHubSmartRunTimeline({ items }: { items: StrategyHubSmartRunTimelineItem[] }) {
  return (
    <div className="mt-2 max-h-28 space-y-1.5 overflow-y-auto border-t border-border/45 pt-2 pr-1">
      {items.map((item, index) => {
        const pct = progressPct(item.progress)
        const title = [item.stageLabel, item.status].filter(Boolean).join(' В· ')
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
  )
}

function StrategyHubEvidenceBadges({ evidence }: { evidence: StrategyPassportEvidenceSummary }) {
  return (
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
  )
}
