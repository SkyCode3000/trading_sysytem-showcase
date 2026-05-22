import {
  AlertTriangle,
  CheckCircle2,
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
import type { EvidenceView } from './strategyPassportArtifactModalModel'
import { shortPassportValue } from './strategyPassportArtifactModalModel'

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

export function StaleEvidencePanel({ evidence }: { evidence: EvidenceView }) {
  const { t } = useI18n()

  if (!evidence.stale) return null
  return (
    <div className="rounded-lg border border-[hsl(var(--tv-red)/0.26)] bg-[hsl(var(--tv-red)/0.08)] px-3 py-2 text-xs text-destructive">
      <div className="flex items-center gap-2 font-semibold">
        <AlertTriangle size={13} />
        {t('modal.passport.staleEvidence')}
      </div>
      {evidence.staleReasons.length > 0 ? (
        <div className="mt-1 leading-5">{evidence.staleReasons[0]}</div>
      ) : null}
    </div>
  )
}

export function EvidenceGatesPanel({ evidence }: { evidence: EvidenceView }) {
  const { t } = useI18n()

  return (
    <div className="rounded-lg border border-border/55 bg-[hsl(var(--surface-soft)/0.12)] px-3 py-3">
      <div className="text-xs font-semibold text-foreground">{t('modal.passport.evidenceGates')}</div>
      <div className="mt-2 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
        {evidence.gates.length > 0 ? (
          evidence.gates.map((gate) => (
            <div
              key={gate.id}
              className={cn(
                'rounded-lg border px-2.5 py-2 text-[10px]',
                toneClassName[stageTone(gate.status)],
              )}
              title={gate.detail}
            >
              <div className="flex items-center gap-1.5">
                <CheckCircle2 size={11} />
                <span className="truncate font-semibold">{gate.label}</span>
              </div>
              <div className="mt-1 truncate capitalize opacity-80">{gate.status}</div>
            </div>
          ))
        ) : (
          <div className="rounded-lg border border-border/55 px-3 py-4 text-xs text-muted-foreground">
            -
          </div>
        )}
      </div>
    </div>
  )
}

export function EvidenceParameterGridPanel({ evidence }: { evidence: EvidenceView }) {
  const { t } = useI18n()

  return (
    <div className="rounded-lg border border-border/55 bg-[hsl(var(--surface-soft)/0.12)] px-3 py-3">
      <div className="flex items-center justify-between gap-2">
        <div className="text-xs font-semibold text-foreground">{t('modal.passport.parameterGrid')}</div>
        <div className="text-[10px] text-muted-foreground">
          {formatCount(evidence.parameterGrid.length)}
        </div>
      </div>
      <div className="mt-2 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
        {evidence.parameterGrid.length > 0 ? (
          evidence.parameterGrid.map((param) => {
            const range =
              param.kind === 'numeric'
                ? [param.min, param.max]
                    .map((value) => (typeof value === 'number' ? String(value) : null))
                    .filter(Boolean)
                    .join('..')
                : param.options.join(', ')
            const detail =
              param.kind === 'numeric'
                ? [range, typeof param.step === 'number' ? t('modal.passport.step', { step: param.step }) : null]
                    .filter(Boolean)
                    .join(' / ')
                : range
            return (
              <div
                key={param.id}
                className="rounded-lg border border-border/55 bg-[hsl(var(--surface-soft)/0.18)] px-2.5 py-2 text-[10px]"
                title={`${param.id}: ${detail}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate font-semibold text-foreground/90">
                    {param.label}
                  </span>
                  {typeof param.points === 'number' ? (
                    <span className="shrink-0 text-muted-foreground">
                      {formatCount(param.points)}
                    </span>
                  ) : null}
                </div>
                <div className="mt-1 truncate text-muted-foreground">{detail || '-'}</div>
              </div>
            )
          })
        ) : (
          <div className="rounded-lg border border-border/55 px-3 py-4 text-xs text-muted-foreground">
            {t('modal.passport.fixedDefaults')}
          </div>
        )}
      </div>
    </div>
  )
}

export function EvidenceQualitySignalsPanel({ evidence }: { evidence: EvidenceView }) {
  const { t } = useI18n()

  return (
    <div className="rounded-lg border border-border/55 bg-[hsl(var(--surface-soft)/0.12)] px-3 py-3">
      <div className="flex items-center justify-between gap-2">
        <div className="text-xs font-semibold text-foreground">{t('modal.passport.qualitySignals')}</div>
        <div className="text-[10px] text-muted-foreground">
          {formatCount(evidence.qualitySignals.length)}
        </div>
      </div>
      <div className="mt-2 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
        {evidence.qualitySignals.length > 0 ? (
          evidence.qualitySignals.map((signal) => (
            <div
              key={signal.id}
              className={cn(
                'rounded-lg border px-2.5 py-2 text-[10px]',
                toneClassName[stageTone(signal.status)],
              )}
              title={signal.detail}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="truncate font-semibold">{signal.label}</span>
                {typeof signal.score === 'number' ? (
                  <span className="shrink-0">{formatPercent(signal.score)}</span>
                ) : null}
              </div>
              <div className="mt-1 truncate capitalize opacity-80">{signal.status}</div>
              <div className="mt-1 line-clamp-2 leading-4 opacity-75">
                {signal.detail || '-'}
              </div>
            </div>
          ))
        ) : (
          <div className="rounded-lg border border-border/55 px-3 py-4 text-xs text-muted-foreground">
            {t('modal.passport.qualityEmpty')}
          </div>
        )}
      </div>
    </div>
  )
}

export function EvidenceValidationWindowsPanel({ evidence }: { evidence: EvidenceView }) {
  const { t } = useI18n()

  return (
    <div className="rounded-lg border border-border/55 bg-[hsl(var(--surface-soft)/0.12)] px-3 py-3">
      <div className="flex items-center justify-between gap-2">
        <div className="text-xs font-semibold text-foreground">{t('modal.passport.validationWindows')}</div>
        <div className="text-[10px] text-muted-foreground">
          {formatCount(evidence.validationWindows.length)}
        </div>
      </div>
      <div className="mt-2 grid gap-2 xl:grid-cols-3">
        {evidence.validationWindows.length > 0 ? (
          evidence.validationWindows.map((validationWindow) => (
            <div
              key={validationWindow.id}
              className={cn(
                'rounded-lg border px-2.5 py-2 text-[10px]',
                toneClassName[stageTone(validationWindow.status)],
              )}
              title={validationWindow.detail}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="truncate font-semibold">{validationWindow.label}</span>
                <span className="shrink-0">{formatPercent(validationWindow.score)}</span>
              </div>
              <div className="mt-1 grid grid-cols-2 gap-1 opacity-80">
                <span>{t('modal.passport.windowMarkets', { count: formatCount(validationWindow.markets) })}</span>
                <span>{t('modal.passport.windowCandidates', { count: formatCount(validationWindow.candidates) })}</span>
                <span>
                  {t('modal.passport.windowBars', {
                    min: formatCount(validationWindow.minBars),
                    max: formatCount(validationWindow.maxBars),
                  })}
                </span>
                <span className="capitalize">{validationWindow.status}</span>
              </div>
              <div className="mt-1 flex flex-wrap gap-1">
                <span className="rounded-full border border-current/20 px-1.5 py-0.5">
                  C {formatPercent(validationWindow.confidenceScore)}
                </span>
                <span className="rounded-full border border-current/20 px-1.5 py-0.5">
                  S {formatPercent(validationWindow.stabilityScore)}
                </span>
                <span className="rounded-full border border-current/20 px-1.5 py-0.5">
                  E {formatPercent(validationWindow.executionScore)}
                </span>
              </div>
              <div className="mt-1 line-clamp-2 leading-4 opacity-75">
                {validationWindow.regimeLabel
                  ? t('modal.passport.regimePrefix', { label: validationWindow.regimeLabel })
                  : ''}
                {t('modal.passport.tradesDrawdown', {
                  trades: formatCount(validationWindow.tradeP90),
                  drawdown: formatCount(validationWindow.drawdownP90),
                  suffix: typeof validationWindow.drawdownP90 === 'number' ? '%' : '',
                })}
              </div>
            </div>
          ))
        ) : (
          <div className="rounded-lg border border-border/55 px-3 py-4 text-xs text-muted-foreground">
            {t('modal.passport.validationEmpty')}
          </div>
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
