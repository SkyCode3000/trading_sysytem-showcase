import type { OptimizerAdaptiveDiagnostics } from '../../lib/api'
import { formatOptimizerResultCount } from './gridOptimizerResultFormatters'
import {
  formatAdaptiveMetricNumber,
  formatAdaptiveQualityLabel,
  formatAdaptiveRatio,
  formatAdaptiveScorePct,
  formatAdaptiveValue,
} from './gridOptimizerAdaptiveFormatters'

type GridOptimizerAdaptiveSummaryProps = {
  adaptiveDiagnostics: OptimizerAdaptiveDiagnostics | null | undefined
  effectiveEvaluatedConfigs: number
  totalConfigs: number
}

export default function GridOptimizerAdaptiveSummary({
  adaptiveDiagnostics,
  effectiveEvaluatedConfigs,
  totalConfigs,
}: GridOptimizerAdaptiveSummaryProps) {
  if (!adaptiveDiagnostics) return null

  const adaptiveTopParameters = adaptiveDiagnostics.top_parameters?.slice(0, 5) ?? []
  const adaptiveMetricSummaries = adaptiveDiagnostics.metric_summaries?.slice(0, 6) ?? []
  const adaptiveQuality = adaptiveDiagnostics.quality ?? null
  const adaptiveProfile = adaptiveDiagnostics.profile ?? null
  const adaptiveHealth = adaptiveDiagnostics.health ?? null
  const adaptiveHealthWindows = adaptiveHealth?.windows ?? null
  const generatedProfile = adaptiveProfile?.generated ?? null
  const adaptiveScanItems = [
    {
      label: 'Evaluated configs',
      value:
        totalConfigs > 0
          ? `${formatOptimizerResultCount(effectiveEvaluatedConfigs)} / ${formatOptimizerResultCount(totalConfigs)}`
          : formatOptimizerResultCount(effectiveEvaluatedConfigs),
    },
    {
      label: 'Input combos',
      value: `${formatOptimizerResultCount(adaptiveDiagnostics.evaluated_input_combinations)} / ${formatOptimizerResultCount(adaptiveDiagnostics.total_input_combinations)}`,
    },
    {
      label: 'Scout',
      value: formatOptimizerResultCount(adaptiveDiagnostics.scout_input_combinations),
    },
    {
      label: 'Focused',
      value: formatOptimizerResultCount(adaptiveDiagnostics.focused_input_combinations),
    },
    {
      label: 'Coverage',
      value: `${adaptiveDiagnostics.coverage_pct.toFixed(2)}%`,
    },
    {
      label: 'Seed',
      value: String(adaptiveDiagnostics.seed),
    },
    ...(adaptiveProfile
      ? [
          {
            label: 'Profile',
            value: adaptiveProfile.used ? 'Used' : generatedProfile ? 'Generated' : 'Skipped',
          },
        ]
      : []),
    ...(adaptiveHealth
      ? [
          {
            label: 'Health',
            value: `${formatAdaptiveScorePct(adaptiveHealth.score)} ${formatAdaptiveQualityLabel(adaptiveHealth.state)}`,
          },
        ]
      : []),
    ...(adaptiveQuality
      ? [
          {
            label: 'Confidence',
            value: formatAdaptiveQualityLabel(adaptiveQuality.confidence),
          },
          {
            label: 'Recommendation',
            value: formatAdaptiveQualityLabel(adaptiveQuality.recommendation),
          },
        ]
      : []),
  ]

  return (
    <>
      <div className="border-b border-border/55 px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="mr-1 font-semibold text-foreground">Adaptive scan</span>
          {adaptiveScanItems.map((item) => (
            <span
              key={item.label}
              className="inline-flex min-h-7 max-w-full items-center gap-1.5 rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.14)] px-2.5 text-muted-foreground"
            >
              <span>{item.label}</span>
              <span className="font-medium text-foreground/88">{item.value}</span>
            </span>
          ))}
        </div>
      </div>

      {adaptiveHealth ? (
        <div className="border-b border-border/55 px-4 py-2.5">
          <div className="grid gap-2 lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)]">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="mr-1 font-semibold text-foreground">Strategy health</span>
              <span className="inline-flex min-h-7 items-center rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.14)] px-2.5 font-medium text-foreground/88">
                {formatAdaptiveScorePct(adaptiveHealth.score)}
              </span>
              <span className="inline-flex min-h-7 items-center rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.14)] px-2.5 text-muted-foreground">
                state&nbsp;
                <span className="font-medium text-foreground/88">
                  {formatAdaptiveQualityLabel(adaptiveHealth.state)}
                </span>
              </span>
              <span className="inline-flex min-h-7 items-center rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.14)] px-2.5 text-muted-foreground">
                perf&nbsp;
                <span className="font-medium text-foreground/88">
                  {formatAdaptiveScorePct(adaptiveHealth.performance_score)}
                </span>
              </span>
              <span className="inline-flex min-h-7 items-center rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.14)] px-2.5 text-muted-foreground">
                stability&nbsp;
                <span className="font-medium text-foreground/88">
                  {formatAdaptiveScorePct(adaptiveHealth.stability_score)}
                </span>
              </span>
              <span className="inline-flex min-h-7 items-center rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.14)] px-2.5 text-muted-foreground">
                confidence&nbsp;
                <span className="font-medium text-foreground/88">
                  {formatAdaptiveScorePct(adaptiveHealth.confidence_score)}
                </span>
              </span>
              {adaptiveHealth.execution_score != null ? (
                <span className="inline-flex min-h-7 items-center rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.14)] px-2.5 text-muted-foreground">
                  execution&nbsp;
                  <span className="font-medium text-foreground/88">
                    {formatAdaptiveScorePct(adaptiveHealth.execution_score)}
                  </span>
                </span>
              ) : null}
              {adaptiveHealth.regime_score != null ? (
                <span className="inline-flex min-h-7 items-center rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.14)] px-2.5 text-muted-foreground">
                  regime&nbsp;
                  <span className="font-medium text-foreground/88">
                    {adaptiveHealth.regime_label
                      ? `${formatAdaptiveQualityLabel(adaptiveHealth.regime_label)} ${formatAdaptiveScorePct(adaptiveHealth.regime_score)}`
                      : formatAdaptiveScorePct(adaptiveHealth.regime_score)}
                  </span>
                </span>
              ) : null}
              <span className="inline-flex min-h-7 items-center rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.14)] px-2.5 text-muted-foreground">
                fragility&nbsp;
                <span className="font-medium text-foreground/88">
                  {formatAdaptiveScorePct(adaptiveHealth.fragility_penalty)}
                </span>
              </span>
              <span className="inline-flex min-h-7 items-center rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.14)] px-2.5 text-muted-foreground">
                degradation&nbsp;
                <span className="font-medium text-foreground/88">
                  {formatAdaptiveScorePct(adaptiveHealth.degradation_penalty)}
                </span>
              </span>
              {adaptiveHealthWindows?.short ? (
                <span className="inline-flex min-h-7 items-center rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.14)] px-2.5 text-muted-foreground">
                  short&nbsp;
                  <span className="font-medium text-foreground/88">
                    {formatAdaptiveScorePct(adaptiveHealthWindows.short.health_score)}
                  </span>
                </span>
              ) : null}
              {adaptiveHealthWindows?.mid ? (
                <span className="inline-flex min-h-7 items-center rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.14)] px-2.5 text-muted-foreground">
                  mid&nbsp;
                  <span className="font-medium text-foreground/88">
                    {formatAdaptiveScorePct(adaptiveHealthWindows.mid.health_score)}
                  </span>
                </span>
              ) : null}
              {adaptiveHealthWindows?.long ? (
                <span className="inline-flex min-h-7 items-center rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.14)] px-2.5 text-muted-foreground">
                  long&nbsp;
                  <span className="font-medium text-foreground/88">
                    {formatAdaptiveScorePct(adaptiveHealthWindows.long.health_score)}
                  </span>
                </span>
              ) : null}
              {adaptiveHealthWindows?.stability_ratio != null ? (
                <span className="inline-flex min-h-7 items-center rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.14)] px-2.5 text-muted-foreground">
                  ratio&nbsp;
                  <span className="font-medium text-foreground/88">
                    {formatAdaptiveRatio(adaptiveHealthWindows.stability_ratio)}
                  </span>
                </span>
              ) : null}
            </div>
            <div className="min-w-0 text-xs leading-5 text-muted-foreground">
              {(adaptiveHealth.reasons ?? []).slice(0, 2).map((reason) => (
                <div key={reason} className="truncate">
                  {reason}
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : null}

      {adaptiveQuality ? (
        <div className="border-b border-border/55 px-4 py-2.5">
          <div className="grid gap-2 lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)]">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="mr-1 font-semibold text-foreground">Quality check</span>
              <span className="inline-flex min-h-7 items-center rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.14)] px-2.5 font-medium text-foreground/88">
                {formatAdaptiveQualityLabel(adaptiveQuality.policy)}
              </span>
              <span className="inline-flex min-h-7 items-center rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.14)] px-2.5 text-muted-foreground">
                stability&nbsp;
                <span className="font-medium text-foreground/88">
                  {formatAdaptiveRatio(adaptiveQuality.seed_stability_ratio)}
                </span>
              </span>
              <span className="inline-flex min-h-7 items-center rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.14)] px-2.5 text-muted-foreground">
                random&nbsp;
                <span className="font-medium text-foreground/88">
                  {adaptiveQuality.adaptive_vs_random_wins ?? 0}/{adaptiveQuality.adaptive_vs_random_trials ?? 0}
                </span>
              </span>
              {adaptiveQuality.local_exact_score_ratio != null ? (
                <span className="inline-flex min-h-7 items-center rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.14)] px-2.5 text-muted-foreground">
                  local exact&nbsp;
                  <span className="font-medium text-foreground/88">
                    {formatAdaptiveRatio(adaptiveQuality.local_exact_score_ratio)}
                  </span>
                </span>
              ) : null}
            </div>
            <div className="min-w-0 text-xs leading-5 text-muted-foreground">
              {(adaptiveQuality.reasons ?? []).slice(0, 2).map((reason) => (
                <div key={reason} className="truncate">
                  {reason}
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : null}

      {adaptiveProfile ? (
        <div className="border-b border-border/55 px-4 py-2.5">
          <div className="grid gap-2 lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)]">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="mr-1 font-semibold text-foreground">Strategy profile</span>
              <span className="inline-flex min-h-7 items-center rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.14)] px-2.5 font-medium text-foreground/88">
                {adaptiveProfile.used ? 'Used' : generatedProfile ? 'Generated' : adaptiveProfile.compatible ? 'Ready' : 'Not matched'}
              </span>
              <span className="inline-flex min-h-7 items-center rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.14)] px-2.5 text-muted-foreground">
                matched&nbsp;
                <span className="font-medium text-foreground/88">
                  {formatOptimizerResultCount(adaptiveProfile.matched_parameters)}
                </span>
              </span>
              <span className="inline-flex min-h-7 items-center rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.14)] px-2.5 text-muted-foreground">
                warmed&nbsp;
                <span className="font-medium text-foreground/88">
                  {formatOptimizerResultCount(
                    adaptiveProfile.warmed_scout_input_combinations +
                      adaptiveProfile.warmed_focused_input_combinations,
                  )}
                </span>
              </span>
              {generatedProfile ? (
                <span className="inline-flex min-h-7 items-center rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.14)] px-2.5 text-muted-foreground">
                  hint&nbsp;
                  <span className="font-medium text-foreground/88">
                    {formatAdaptiveQualityLabel(generatedProfile.confidence_hint)}
                  </span>
                </span>
              ) : null}
            </div>
            <div className="min-w-0 text-xs leading-5 text-muted-foreground">
              {(adaptiveProfile.reasons ?? []).slice(0, 2).map((reason) => (
                <div key={reason} className="truncate">
                  {reason}
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : null}

      {adaptiveTopParameters.length > 0 ? (
        <div className="border-b border-border/55 px-4 py-2.5">
          <div className="flex flex-wrap items-center gap-2">
            {adaptiveTopParameters.map((param) => (
              <div
                key={param.id}
                className="inline-flex max-w-full items-center gap-2 rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.18)] px-2.5 py-1.5 text-xs"
              >
                <span className="truncate font-medium text-foreground">{param.title || param.id}</span>
                <span className="text-muted-foreground">best</span>
                <span className="truncate text-foreground/86">{formatAdaptiveValue(param.best_value)}</span>
                <span className="text-muted-foreground">range {param.score_range.toFixed(2)}</span>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {adaptiveMetricSummaries.length > 0 ? (
        <div className="border-b border-border/55 px-4 py-2.5">
          <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {adaptiveMetricSummaries.map((metric) => (
              <div
                key={metric.id}
                className="min-w-0 rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.14)] px-2.5 py-2 text-xs"
              >
                <div className="truncate font-medium text-foreground">{metric.title || metric.id}</div>
                <div className="mt-1 flex flex-wrap gap-x-2 gap-y-1 text-muted-foreground">
                  <span>mean {formatAdaptiveMetricNumber(metric.mean)}</span>
                  <span>median {formatAdaptiveMetricNumber(metric.median)}</span>
                  <span>
                    p10-p90 {formatAdaptiveMetricNumber(metric.p10)}..{formatAdaptiveMetricNumber(metric.p90)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </>
  )
}
