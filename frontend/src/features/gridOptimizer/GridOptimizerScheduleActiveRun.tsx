import type { OptimizerRunSummary } from '../../lib/api'
import { useI18n } from '../../i18n'
import { cn } from '../../lib/cn'
import {
  type ActiveScheduleStatus,
} from './gridOptimizerScheduleDisplay'
import { formatOptimizerStageLabel } from './gridOptimizerI18n'

interface GridOptimizerScheduleActiveRunProps {
  activeRun: OptimizerRunSummary
  activeStatus: ActiveScheduleStatus | null
  formatPresetCount: (value: number | bigint) => string
  formatDurationMs: (value: number | null | undefined) => string
}

export default function GridOptimizerScheduleActiveRun({
  activeRun,
  activeStatus,
  formatPresetCount,
  formatDurationMs,
}: GridOptimizerScheduleActiveRunProps) {
  const { t } = useI18n()

  return (
    <div className="mt-2.5 rounded-[14px] border border-border/55 bg-[hsl(var(--surface-soft)/0.12)] px-3 py-2.5">
      <div className="flex items-center justify-between gap-3 text-xs">
        <span className="text-muted-foreground">
          {activeStatus === 'queued' ? t('scan.schedules.queuedRun') : t('scan.schedules.activeRun')}
        </span>
        <span className="font-medium text-foreground">
          {activeStatus === 'queued'
            ? activeRun.queue_position != null
              ? t('scan.schedules.queue', { position: activeRun.queue_position })
              : t('scan.schedules.waitingInQueue')
            : formatOptimizerStageLabel(t, activeRun.stage)}
        </span>
      </div>

      {activeRun.message ? <div className="mt-1 text-[11px] text-muted-foreground">{activeRun.message}</div> : null}

      {typeof activeRun.progress === 'number' && Number.isFinite(activeRun.progress) ? (
        <>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[hsl(var(--surface-soft)/0.42)]">
            <div
              className={cn(
                'h-full rounded-full',
                activeStatus === 'queued'
                  ? 'bg-[linear-gradient(90deg,hsl(var(--tv-amber)),hsl(var(--tv-amber)/0.7))]'
                  : activeStatus === 'canceling'
                    ? 'bg-[linear-gradient(90deg,hsl(var(--tv-red)),hsl(var(--tv-red)/0.7))]'
                    : 'bg-[linear-gradient(90deg,hsl(var(--primary)),hsl(var(--tv-blue)))]',
              )}
              style={{
                width: `${Math.max(0, Math.min(100, activeRun.progress * 100))}%`,
              }}
            />
          </div>
          <div className="mt-2 flex items-center justify-between gap-3 text-[11px] text-muted-foreground">
            <span>
              {activeRun.processed_configs != null && activeRun.total_configs != null
                ? `${formatPresetCount(activeRun.processed_configs)} / ${formatPresetCount(activeRun.total_configs)}`
                : t('scan.schedules.progressAvailable')}
            </span>
            <span className="font-medium text-foreground">
              {(activeRun.progress * 100).toFixed(activeRun.progress >= 0.1 ? 1 : 2)}%
            </span>
          </div>
        </>
      ) : null}

      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
        {activeRun.eta_ms != null ? (
          <span>
            {t('scan.schedules.eta')}{' '}
            <span className="font-medium text-foreground">{formatDurationMs(activeRun.eta_ms)}</span>
          </span>
        ) : null}
        {activeRun.total_configs != null ? (
          <span>
            {t('scan.history.configs')}{' '}
            <span className="font-medium text-foreground">{formatPresetCount(activeRun.total_configs)}</span>
          </span>
        ) : null}
      </div>
    </div>
  )
}
