import type { OptimizerAdaptiveDiagnostics } from '../../lib/api'
import { useI18n } from '../../i18n'
import { formatOptimizerResultCount } from './gridOptimizerResultFormatters'
import {
  formatAdaptiveRatio,
  formatAdaptiveScorePct,
} from './gridOptimizerAdaptiveFormatters'
import {
  formatAdaptiveQualityLabel as formatOptimizerAdaptiveQualityLabel,
  formatOptimizerAdaptiveLabel,
} from './gridOptimizerI18n'
import {
  GridOptimizerAdaptivePill,
  GridOptimizerAdaptiveReasons,
} from './GridOptimizerAdaptivePill'

type AdaptiveHealth = NonNullable<OptimizerAdaptiveDiagnostics['health']>
type AdaptiveQuality = NonNullable<OptimizerAdaptiveDiagnostics['quality']>
type AdaptiveProfile = NonNullable<OptimizerAdaptiveDiagnostics['profile']>

export function GridOptimizerAdaptiveHealthSection({ health }: { health: AdaptiveHealth | null }) {
  const { t } = useI18n()
  if (!health) return null
  const windows = health.windows ?? null

  return (
    <div className="border-b border-border/55 px-4 py-2.5">
      <div className="grid gap-2 lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)]">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="mr-1 font-semibold text-foreground">{t('scan.adaptive.strategyHealth')}</span>
          <GridOptimizerAdaptivePill value={formatAdaptiveScorePct(health.score)} strong />
          <GridOptimizerAdaptivePill label={t('scan.adaptive.state')} value={formatOptimizerAdaptiveLabel(t, health.state)} />
          <GridOptimizerAdaptivePill label={t('scan.adaptive.perf')} value={formatAdaptiveScorePct(health.performance_score)} />
          <GridOptimizerAdaptivePill label={t('scan.adaptive.stability')} value={formatAdaptiveScorePct(health.stability_score)} />
          <GridOptimizerAdaptivePill label={t('scan.adaptive.confidence')} value={formatAdaptiveScorePct(health.confidence_score)} />
          {health.execution_score != null ? (
            <GridOptimizerAdaptivePill label={t('scan.adaptive.execution')} value={formatAdaptiveScorePct(health.execution_score)} />
          ) : null}
          {health.regime_score != null ? (
            <GridOptimizerAdaptivePill
              label={t('scan.adaptive.regime')}
              value={
                health.regime_label
                  ? `${formatOptimizerAdaptiveLabel(t, health.regime_label)} ${formatAdaptiveScorePct(health.regime_score)}`
                  : formatAdaptiveScorePct(health.regime_score)
              }
            />
          ) : null}
          <GridOptimizerAdaptivePill label={t('scan.adaptive.fragility')} value={formatAdaptiveScorePct(health.fragility_penalty)} />
          <GridOptimizerAdaptivePill label={t('scan.adaptive.degradation')} value={formatAdaptiveScorePct(health.degradation_penalty)} />
          {windows?.short ? (
            <GridOptimizerAdaptivePill label={t('scan.adaptive.short')} value={formatAdaptiveScorePct(windows.short.health_score)} />
          ) : null}
          {windows?.mid ? (
            <GridOptimizerAdaptivePill label={t('scan.adaptive.mid')} value={formatAdaptiveScorePct(windows.mid.health_score)} />
          ) : null}
          {windows?.long ? (
            <GridOptimizerAdaptivePill label={t('scan.adaptive.long')} value={formatAdaptiveScorePct(windows.long.health_score)} />
          ) : null}
          {windows?.stability_ratio != null ? (
            <GridOptimizerAdaptivePill label={t('scan.adaptive.ratio')} value={formatAdaptiveRatio(windows.stability_ratio)} />
          ) : null}
        </div>
        <GridOptimizerAdaptiveReasons reasons={health.reasons} />
      </div>
    </div>
  )
}

export function GridOptimizerAdaptiveQualitySection({ quality }: { quality: AdaptiveQuality | null }) {
  const { t } = useI18n()
  if (!quality) return null

  return (
    <div className="border-b border-border/55 px-4 py-2.5">
      <div className="grid gap-2 lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)]">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="mr-1 font-semibold text-foreground">{t('scan.adaptive.qualityCheck')}</span>
          <GridOptimizerAdaptivePill value={formatOptimizerAdaptiveQualityLabel(t, quality.policy)} strong />
          <GridOptimizerAdaptivePill label={t('scan.adaptive.stability')} value={formatAdaptiveRatio(quality.seed_stability_ratio)} />
          <GridOptimizerAdaptivePill
            label={t('scan.adaptive.random')}
            value={`${quality.adaptive_vs_random_wins ?? 0}/${quality.adaptive_vs_random_trials ?? 0}`}
          />
          {quality.local_exact_score_ratio != null ? (
            <GridOptimizerAdaptivePill label={t('scan.adaptive.localExact')} value={formatAdaptiveRatio(quality.local_exact_score_ratio)} />
          ) : null}
        </div>
        <GridOptimizerAdaptiveReasons reasons={quality.reasons} />
      </div>
    </div>
  )
}

export function GridOptimizerAdaptiveProfileSection({ profile }: { profile: AdaptiveProfile | null }) {
  const { t } = useI18n()
  if (!profile) return null
  const generatedProfile = profile.generated ?? null

  return (
    <div className="border-b border-border/55 px-4 py-2.5">
      <div className="grid gap-2 lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)]">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="mr-1 font-semibold text-foreground">{t('scan.adaptive.strategyProfile')}</span>
          <GridOptimizerAdaptivePill
            value={
              profile.used
                ? t('scan.adaptive.used')
                : generatedProfile
                  ? t('scan.adaptive.generated')
                  : profile.compatible
                    ? t('scan.adaptive.ready')
                    : t('scan.adaptive.notMatched')
            }
            strong
          />
          <GridOptimizerAdaptivePill
            label={t('scan.adaptive.matched')}
            value={formatOptimizerResultCount(profile.matched_parameters)}
          />
          <GridOptimizerAdaptivePill
            label={t('scan.adaptive.warmed')}
            value={formatOptimizerResultCount(
              profile.warmed_scout_input_combinations + profile.warmed_focused_input_combinations,
            )}
          />
          {generatedProfile ? (
            <GridOptimizerAdaptivePill
              label={t('scan.adaptive.hint')}
              value={formatOptimizerAdaptiveLabel(t, generatedProfile.confidence_hint)}
            />
          ) : null}
        </div>
        <GridOptimizerAdaptiveReasons reasons={profile.reasons} />
      </div>
    </div>
  )
}
