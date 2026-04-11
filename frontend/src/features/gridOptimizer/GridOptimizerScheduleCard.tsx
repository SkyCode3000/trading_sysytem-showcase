import { Loader2, MoreHorizontal } from 'lucide-react'
import type { OptimizerRunSummary, OptimizerSchedule } from '../../lib/api'
import { cn } from '../../lib/cn'
import {
  ACTIVE_SCHEDULE_STATUS_STYLES,
  type ActiveScheduleStatus,
  formatActiveScheduleStatusLabel,
  formatScheduleCadence,
  formatScheduleNextRun,
  getActiveScheduleStatus,
} from './gridOptimizerScheduleDisplay'
import GridOptimizerScheduleActiveRun from './GridOptimizerScheduleActiveRun'
import GridOptimizerScheduleSummaryGrid from './GridOptimizerScheduleSummaryGrid'

interface GridOptimizerScheduleCardProps {
  schedule: OptimizerSchedule
  activeRun: OptimizerRunSummary | null
  runningScheduleId: string | null
  triggerRefs: { current: Map<string, HTMLButtonElement> }
  onToggleMenu: (scheduleId: string) => void
  formatListLabel: (items: string[] | undefined, emptyLabel: string) => string
  formatDateRangeLabel: (
    range?: { from: number; to: number } | null,
    lookback?: OptimizerSchedule['request_summary']['lookback'] | OptimizerSchedule['request']['lookback'],
  ) => string
  formatPresetCount: (value: number | bigint) => string
  formatDurationMs: (value: number | null | undefined) => string
}

const getScheduleCardTone = (enabled: boolean, activeStatus: ActiveScheduleStatus | null) => {
  if (activeStatus === 'running') {
    return 'border-[hsl(var(--primary)/0.18)] bg-[hsl(var(--surface-soft)/0.2)]'
  }
  if (activeStatus === 'queued') {
    return 'border-[hsl(var(--tv-amber)/0.24)] bg-[hsl(var(--surface-soft)/0.18)]'
  }
  if (activeStatus === 'canceling') {
    return 'border-[hsl(var(--tv-red)/0.22)] bg-[hsl(var(--surface-soft)/0.16)]'
  }
  return enabled
    ? 'border-border/65 bg-[hsl(var(--surface-soft)/0.12)]'
    : 'border-border/55 bg-[hsl(var(--surface-soft)/0.1)] opacity-85'
}

export default function GridOptimizerScheduleCard({
  schedule,
  activeRun,
  runningScheduleId,
  triggerRefs,
  onToggleMenu,
  formatListLabel,
  formatDateRangeLabel,
  formatPresetCount,
  formatDurationMs,
}: GridOptimizerScheduleCardProps) {
  const activeStatus = getActiveScheduleStatus(activeRun)
  const isRunningNow = runningScheduleId === schedule.id || activeStatus != null

  return (
    <div className={cn('rounded-[18px] border px-3.5 py-3', getScheduleCardTone(schedule.enabled, activeStatus))}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={cn(
                'inline-flex items-center rounded-full border px-2 py-0.5 text-[9px] font-semibold uppercase tracking-[0.16em]',
                schedule.enabled
                  ? 'border-[hsl(var(--primary)/0.22)] bg-[hsl(var(--surface-soft)/0.9)] text-[hsl(var(--primary)/0.92)]'
                  : 'border-border/75 bg-[hsl(var(--surface-soft)/0.25)] text-muted-foreground',
              )}
            >
              {schedule.enabled ? 'Enabled' : 'Paused'}
            </span>
            {activeStatus ? (
              <span
                className={cn(
                  'inline-flex items-center rounded-full border px-2 py-0.5 text-[9px] font-semibold uppercase tracking-[0.16em]',
                  ACTIVE_SCHEDULE_STATUS_STYLES[activeStatus],
                )}
              >
                {formatActiveScheduleStatusLabel(activeStatus)}
              </span>
            ) : null}
            <span className="text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
              {formatScheduleCadence(schedule)}
            </span>
          </div>
          <div className="mt-1.5 truncate text-[15px] font-semibold text-foreground">{schedule.name}</div>
          <div className="mt-1 text-xs text-muted-foreground">
            {activeStatus
              ? `Active now - ${formatActiveScheduleStatusLabel(activeStatus).toLowerCase()}`
              : `Next run ${formatScheduleNextRun(schedule.next_run_at)}`}
          </div>
        </div>

        <div className="relative">
          <button
            type="button"
            aria-label="Schedule actions"
            ref={(node) => {
              if (node) triggerRefs.current.set(schedule.id, node)
              else triggerRefs.current.delete(schedule.id)
            }}
            onClick={() => onToggleMenu(schedule.id)}
            className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-border/75 bg-[hsl(var(--surface-soft)/0.34)] text-muted-foreground transition hover:border-primary/18 hover:text-foreground"
          >
            {isRunningNow ? <Loader2 size={15} className="animate-spin" /> : <MoreHorizontal size={15} />}
          </button>
        </div>
      </div>

      {activeRun ? (
        <GridOptimizerScheduleActiveRun
          activeRun={activeRun}
          activeStatus={activeStatus}
          formatPresetCount={formatPresetCount}
          formatDurationMs={formatDurationMs}
        />
      ) : null}

      <GridOptimizerScheduleSummaryGrid
        schedule={schedule}
        formatListLabel={formatListLabel}
        formatDateRangeLabel={formatDateRangeLabel}
      />
    </div>
  )
}
