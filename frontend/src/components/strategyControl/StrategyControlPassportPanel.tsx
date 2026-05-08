import type { StrategyControlSnapshot } from '../../lib/api'
import { cn } from '../../lib/cn'
import {
  formatPercent,
  passportTone,
  riskTone,
  stageTone,
  toneClassName,
} from './strategyControlModel'

type StrategyControlPassportPanelProps = {
  compact: boolean
  passport: NonNullable<StrategyControlSnapshot['passport']>
}

export default function StrategyControlPassportPanel({
  compact,
  passport,
}: StrategyControlPassportPanelProps) {
  return (
    <div className="mt-3 rounded-lg border border-border/55 bg-[hsl(var(--surface)/0.30)] px-3 py-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-foreground">Strategy Passport</span>
            <span
              className={cn(
                'inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.12em]',
                toneClassName[passportTone(passport.readiness_state)],
              )}
            >
              {passport.readiness_label}
            </span>
          </div>
          <p className="mt-1 max-w-3xl text-xs leading-5 text-muted-foreground">
            {passport.reason}
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap gap-2">
          <div className="min-w-[74px] rounded-lg border border-border/55 bg-[hsl(var(--surface-soft)/0.36)] px-2.5 py-2">
            <div className="text-[10px] uppercase tracking-[0.12em] text-muted-foreground">
              Trust
            </div>
            <div className="mt-0.5 text-sm font-semibold text-foreground">
              {formatPercent(passport.trust_score)}
            </div>
          </div>
          <div
            className={cn(
              'min-w-[74px] rounded-lg border px-2.5 py-2',
              toneClassName[riskTone(passport.risk_level)],
            )}
          >
            <div className="text-[10px] uppercase tracking-[0.12em] opacity-80">
              Risk
            </div>
            <div className="mt-0.5 text-sm font-semibold capitalize">
              {passport.risk_level}
            </div>
          </div>
        </div>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-8">
        {passport.stages.map((stage) => (
          <div
            key={stage.id}
            className={cn(
              'min-h-[64px] rounded-lg border px-2.5 py-2',
              toneClassName[stageTone(stage.status)],
            )}
            title={stage.detail}
          >
            <div className="truncate text-[11px] font-semibold">{stage.label}</div>
            <div className="mt-1 truncate text-[10px] capitalize opacity-80">
              {stage.status}
            </div>
            {!compact ? (
              <div className="mt-1 line-clamp-2 text-[10px] leading-4 opacity-70">
                {stage.detail}
              </div>
            ) : null}
          </div>
        ))}
      </div>

      {!compact ? (
        <>
          <div className="mt-3 grid gap-2 text-xs sm:grid-cols-4">
            {[
              ['Historical', passport.metrics.historical_health_score],
              ['Coverage', passport.evidence.coverage_score],
              ['Confidence', passport.evidence.confidence_score],
              ['Regime', passport.metrics.regime_match_score],
            ].map(([label, value]) => (
              <div
                key={label}
                className="rounded-lg border border-border/45 bg-[hsl(var(--surface)/0.22)] px-3 py-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-muted-foreground">{label}</span>
                  <span className="font-medium text-foreground">
                    {typeof value === 'number' ? formatPercent(value) : '-'}
                  </span>
                </div>
              </div>
            ))}
          </div>

          <div className="mt-3 rounded-lg border border-border/45 bg-[hsl(var(--surface)/0.18)] px-3 py-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
              <span className="font-semibold text-foreground">Evidence</span>
              <span className="truncate">
                {passport.evidence.market_slots} slots / {passport.evidence.execution_mode ?? 'mode pending'} / {passport.evidence.grid_hash ?? 'grid pending'}
              </span>
            </div>
            <div className="mt-2 grid gap-1.5 sm:grid-cols-3">
              {passport.evidence.gates.slice(0, 6).map((gate) => (
                <div
                  key={gate.id}
                  className={cn(
                    'rounded-lg border px-2.5 py-2 text-[10px]',
                    toneClassName[stageTone(gate.status)],
                  )}
                  title={gate.detail}
                >
                  <div className="truncate font-semibold">{gate.label}</div>
                  <div className="mt-0.5 truncate capitalize opacity-80">{gate.status}</div>
                </div>
              ))}
            </div>
            {passport.evidence.stale_reasons.length > 0 ? (
              <div className="mt-2 text-[11px] leading-5 text-destructive">
                {passport.evidence.stale_reasons[0]}
              </div>
            ) : null}
          </div>
        </>
      ) : null}
    </div>
  )
}
