import type { OptimizerAdaptiveDiagnostics } from '../../lib/api'
import { formatOptimizerResultCount } from './gridOptimizerResultFormatters'
import {
  formatAdaptiveQualityLabel,
  formatAdaptiveRatio,
  formatAdaptiveScorePct,
} from './gridOptimizerAdaptiveFormatters'
import {
  GridOptimizerAdaptivePill,
  GridOptimizerAdaptiveReasons,
} from './GridOptimizerAdaptivePill'

type AdaptiveHealth = NonNullable<OptimizerAdaptiveDiagnostics['health']>
type AdaptiveQuality = NonNullable<OptimizerAdaptiveDiagnostics['quality']>
type AdaptiveProfile = NonNullable<OptimizerAdaptiveDiagnostics['profile']>

export function GridOptimizerAdaptiveHealthSection({ health }: { health: AdaptiveHealth | null }) {
  if (!health) return null
  const windows = health.windows ?? null

  return (
    <div className="border-b border-border/55 px-4 py-2.5">
      <div className="grid gap-2 lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)]">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="mr-1 font-semibold text-foreground">Strategy health</span>
          <GridOptimizerAdaptivePill value={formatAdaptiveScorePct(health.score)} strong />
          <GridOptimizerAdaptivePill label="state" value={formatAdaptiveQualityLabel(health.state)} />
          <GridOptimizerAdaptivePill label="perf" value={formatAdaptiveScorePct(health.performance_score)} />
          <GridOptimizerAdaptivePill label="stability" value={formatAdaptiveScorePct(health.stability_score)} />
          <GridOptimizerAdaptivePill label="confidence" value={formatAdaptiveScorePct(health.confidence_score)} />
          {health.execution_score != null ? (
            <GridOptimizerAdaptivePill label="execution" value={formatAdaptiveScorePct(health.execution_score)} />
          ) : null}
          {health.regime_score != null ? (
            <GridOptimizerAdaptivePill
              label="regime"
              value={
                health.regime_label
                  ? `${formatAdaptiveQualityLabel(health.regime_label)} ${formatAdaptiveScorePct(health.regime_score)}`
                  : formatAdaptiveScorePct(health.regime_score)
              }
            />
          ) : null}
          <GridOptimizerAdaptivePill label="fragility" value={formatAdaptiveScorePct(health.fragility_penalty)} />
          <GridOptimizerAdaptivePill label="degradation" value={formatAdaptiveScorePct(health.degradation_penalty)} />
          {windows?.short ? (
            <GridOptimizerAdaptivePill label="short" value={formatAdaptiveScorePct(windows.short.health_score)} />
          ) : null}
          {windows?.mid ? (
            <GridOptimizerAdaptivePill label="mid" value={formatAdaptiveScorePct(windows.mid.health_score)} />
          ) : null}
          {windows?.long ? (
            <GridOptimizerAdaptivePill label="long" value={formatAdaptiveScorePct(windows.long.health_score)} />
          ) : null}
          {windows?.stability_ratio != null ? (
            <GridOptimizerAdaptivePill label="ratio" value={formatAdaptiveRatio(windows.stability_ratio)} />
          ) : null}
        </div>
        <GridOptimizerAdaptiveReasons reasons={health.reasons} />
      </div>
    </div>
  )
}

export function GridOptimizerAdaptiveQualitySection({ quality }: { quality: AdaptiveQuality | null }) {
  if (!quality) return null

  return (
    <div className="border-b border-border/55 px-4 py-2.5">
      <div className="grid gap-2 lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)]">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="mr-1 font-semibold text-foreground">Quality check</span>
          <GridOptimizerAdaptivePill value={formatAdaptiveQualityLabel(quality.policy)} strong />
          <GridOptimizerAdaptivePill label="stability" value={formatAdaptiveRatio(quality.seed_stability_ratio)} />
          <GridOptimizerAdaptivePill
            label="random"
            value={`${quality.adaptive_vs_random_wins ?? 0}/${quality.adaptive_vs_random_trials ?? 0}`}
          />
          {quality.local_exact_score_ratio != null ? (
            <GridOptimizerAdaptivePill label="local exact" value={formatAdaptiveRatio(quality.local_exact_score_ratio)} />
          ) : null}
        </div>
        <GridOptimizerAdaptiveReasons reasons={quality.reasons} />
      </div>
    </div>
  )
}

export function GridOptimizerAdaptiveProfileSection({ profile }: { profile: AdaptiveProfile | null }) {
  if (!profile) return null
  const generatedProfile = profile.generated ?? null

  return (
    <div className="border-b border-border/55 px-4 py-2.5">
      <div className="grid gap-2 lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)]">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="mr-1 font-semibold text-foreground">Strategy profile</span>
          <GridOptimizerAdaptivePill
            value={profile.used ? 'Used' : generatedProfile ? 'Generated' : profile.compatible ? 'Ready' : 'Not matched'}
            strong
          />
          <GridOptimizerAdaptivePill
            label="matched"
            value={formatOptimizerResultCount(profile.matched_parameters)}
          />
          <GridOptimizerAdaptivePill
            label="warmed"
            value={formatOptimizerResultCount(
              profile.warmed_scout_input_combinations + profile.warmed_focused_input_combinations,
            )}
          />
          {generatedProfile ? (
            <GridOptimizerAdaptivePill
              label="hint"
              value={formatAdaptiveQualityLabel(generatedProfile.confidence_hint)}
            />
          ) : null}
        </div>
        <GridOptimizerAdaptiveReasons reasons={profile.reasons} />
      </div>
    </div>
  )
}
