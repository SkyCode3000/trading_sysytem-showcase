import {
  FileText,
  Hash,
} from 'lucide-react'
import type {
  StrategyCertificationEventSummary,
  StrategyPassportArtifactSummary,
} from '../../../lib/api'
import { useI18n } from '../../../i18n'
import { cn } from '../../../lib/cn'
import {
  formatCount,
  formatPercent,
  formatRelativeTime,
  passportTone,
  stageTone,
  toneClassName,
  type StrategyHubTone,
} from './strategyHubModel'
import { shortPassportValue } from './strategyPassportArtifactModalModel'

export {
  EvidenceGatesPanel,
  EvidenceParameterGridPanel,
  EvidenceQualitySignalsPanel,
  EvidenceValidationWindowsPanel,
  StaleEvidencePanel,
} from './StrategyPassportEvidencePanels'

export function ArtifactListItem({
  artifact,
  active,
  onSelect,
}: {
  artifact: StrategyPassportArtifactSummary
  active: boolean
  onSelect: () => void
}) {
  const { t } = useI18n()

  return (
    <button
      type="button"
      onClick={onSelect}
      className={cn(
        'w-full rounded-lg border px-3 py-2 text-left transition',
        active
          ? 'border-[hsl(var(--primary)/0.34)] bg-[hsl(var(--primary)/0.10)]'
          : 'border-border/55 bg-[hsl(var(--surface-soft)/0.16)] hover:border-[hsl(var(--primary)/0.22)] hover:bg-[hsl(var(--surface-soft)/0.28)]',
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="truncate text-xs font-semibold text-foreground">
            {artifact.readiness_state}
          </div>
          <div className="mt-1 flex flex-wrap gap-1.5 text-[10px] text-muted-foreground">
            <span>{formatRelativeTime(artifact.created_at)}</span>
            <span>{t('modal.passport.countSlots', { count: formatCount(artifact.market_slots) })}</span>
          </div>
        </div>
        <div
          className={cn(
            'shrink-0 rounded-lg border px-2 py-1 text-right',
            toneClassName[passportTone(artifact.readiness_state)],
          )}
        >
          <div className="text-xs font-semibold">{formatPercent(artifact.trust_score)}</div>
        </div>
      </div>
    </button>
  )
}

export function EvidenceMetric({
  label,
  value,
  tone = 'neutral',
}: {
  label: string
  value: string
  tone?: StrategyHubTone
}) {
  return (
    <div className={cn('rounded-lg border px-3 py-2', toneClassName[tone])}>
      <div className="text-[10px] font-semibold uppercase tracking-[0.12em] opacity-75">
        {label}
      </div>
      <div className="mt-1 truncate text-sm font-semibold" title={value}>
        {value}
      </div>
    </div>
  )
}

export function EvidenceHashTile({
  icon,
  label,
  value,
}: {
  icon: 'artifact' | 'hash'
  label: string
  value?: string | null
}) {
  const Icon = icon === 'artifact' ? FileText : Hash
  return (
    <div className="rounded-lg border border-border/55 bg-[hsl(var(--surface-soft)/0.14)] px-3 py-2">
      <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
        <Icon size={11} />
        {label}
      </div>
      <div className="mt-1 truncate font-mono text-[11px] text-foreground" title={value ?? ''}>
        {shortPassportValue(value)}
      </div>
    </div>
  )
}

export function EvidenceChipsPanel({
  label,
  items,
}: {
  label: string
  items: string[]
}) {
  return (
    <div className="rounded-lg border border-border/55 bg-[hsl(var(--surface-soft)/0.12)] px-3 py-3">
      <div className="text-xs font-semibold text-foreground">{label}</div>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {items.length > 0 ? (
          items.map((item) => (
            <span
              key={item}
              className="rounded-full border border-border/55 bg-[hsl(var(--surface-soft)/0.22)] px-2 py-0.5 text-[10px] text-muted-foreground"
            >
              {item}
            </span>
          ))
        ) : (
          <span className="text-xs text-muted-foreground">-</span>
        )}
      </div>
    </div>
  )
}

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
