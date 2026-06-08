import { AlertTriangle, CheckCircle2 } from 'lucide-react'
import { useI18n } from '../../../i18n'
import { cn } from '../../../lib/cn'
import {
  formatCount,
  formatPercent,
  stageTone,
  toneClassName,
} from './strategyHubModel'
import type { EvidenceView } from './strategyPassportArtifactModalModel'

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
