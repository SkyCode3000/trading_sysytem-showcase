import type { OptimizerSchedule } from '../../lib/api'
import { useI18n } from '../../i18n'
import {
  formatOptimizerExecutionModeLabel,
  formatOptimizerSortLabel,
} from './gridOptimizerI18n'

interface GridOptimizerScheduleSummaryGridProps {
  schedule: OptimizerSchedule
  formatListLabel: (items: string[] | undefined, emptyLabel: string) => string
  formatDateRangeLabel: (
    range?: { from: number; to: number } | null,
    lookback?: OptimizerSchedule['request_summary']['lookback'] | OptimizerSchedule['request']['lookback'],
  ) => string
}

export default function GridOptimizerScheduleSummaryGrid({
  schedule,
  formatListLabel,
  formatDateRangeLabel,
}: GridOptimizerScheduleSummaryGridProps) {
  const { t } = useI18n()

  return (
    <div className="mt-3 grid gap-x-3 gap-y-1 text-xs sm:grid-cols-2">
      <div className="flex items-center justify-between gap-3">
        <span className="uppercase tracking-[0.14em] text-muted-foreground">{t('scan.history.pairs')}</span>
        <span className="truncate font-medium text-foreground">
          {formatListLabel(schedule.request_summary.symbols, t('scan.schedules.notSet'))}
        </span>
      </div>
      <div className="flex items-center justify-between gap-3">
        <span className="uppercase tracking-[0.14em] text-muted-foreground">{t('scan.history.frames')}</span>
        <span className="truncate font-medium text-foreground">
          {formatListLabel(schedule.request_summary.timeframes, t('scan.schedules.notSet'))}
        </span>
      </div>
      <div className="flex items-center justify-between gap-3">
        <span className="uppercase tracking-[0.14em] text-muted-foreground">{t('scan.schedules.summaryMode')}</span>
        <span className="truncate font-medium text-foreground">
          {formatOptimizerExecutionModeLabel(t, schedule.request_summary.execution_mode)}
        </span>
      </div>
      <div className="flex items-center justify-between gap-3">
        <span className="uppercase tracking-[0.14em] text-muted-foreground">{t('scan.schedules.summarySort')}</span>
        <span className="truncate font-medium text-foreground">
          {formatOptimizerSortLabel(t, schedule.request_summary.sort_by)}
        </span>
      </div>
      <div className="flex items-center justify-between gap-3 sm:col-span-2">
        <span className="uppercase tracking-[0.14em] text-muted-foreground">{t('scan.history.range')}</span>
        <span className="truncate font-medium text-foreground">
          {formatDateRangeLabel(
            schedule.request_summary.range,
            schedule.request_summary.lookback ?? schedule.request.lookback,
          )}
        </span>
      </div>
      {schedule.last_error ? (
        <div className="sm:col-span-2 rounded-[12px] border border-[hsl(var(--tv-red)/0.35)] bg-[hsl(var(--tv-red)/0.12)] px-3 py-2 text-[11px] text-[hsl(var(--tv-red))]">
          {schedule.last_error}
        </div>
      ) : null}
    </div>
  )
}
