import type { StrategyCertificationEventSummary } from '../../../lib/api'
import { useI18n } from '../../../i18n'
import { cn } from '../../../lib/cn'
import {
  formatCount,
  formatPercent,
  formatRelativeTime,
  stageTone,
  toneClassName,
} from './strategyHubModel'

export function CertificationTimelinePanel({
  events,
}: {
  events: StrategyCertificationEventSummary[]
}) {
  const { t } = useI18n()

  return (
    <div className="rounded-lg border border-border/55 bg-[hsl(var(--surface-soft)/0.12)] px-3 py-3">
      <div className="flex items-center justify-between gap-2">
        <div className="text-xs font-semibold text-foreground">{t('modal.passport.certificationTimeline')}</div>
        <div className="text-[10px] text-muted-foreground">{formatCount(events.length)}</div>
      </div>
      <div className="mt-3 space-y-2">
        {events.length > 0 ? (
          events.map((event) => (
            <div
              key={event.id}
              className={cn(
                'rounded-lg border px-3 py-2',
                toneClassName[stageTone(event.stage === 'passport_artifact' ? 'passed' : event.status)],
              )}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="truncate text-xs font-semibold">{event.stage_label}</div>
                  <div className="mt-0.5 truncate text-[10px] capitalize opacity-80">
                    {event.event_type} / {event.stage}
                  </div>
                </div>
                <div className="shrink-0 text-right text-[10px] opacity-80">
                  <div>{formatPercent(event.progress)}</div>
                  <div>{formatRelativeTime(event.created_at)}</div>
                </div>
              </div>
              <div className="mt-1 line-clamp-2 text-[11px] leading-5 opacity-90" title={event.message}>
                {event.message}
              </div>
              {event.detail ? (
                <div className="mt-1 line-clamp-2 text-[10px] leading-4 opacity-75" title={event.detail}>
                  {event.detail}
                </div>
              ) : null}
            </div>
          ))
        ) : (
          <div className="rounded-lg border border-border/55 px-3 py-4 text-xs text-muted-foreground">
            {t('modal.passport.timelineEmpty')}
          </div>
        )}
      </div>
    </div>
  )
}
