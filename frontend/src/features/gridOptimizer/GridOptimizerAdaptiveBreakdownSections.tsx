import type { OptimizerAdaptiveDiagnostics } from '../../lib/api'
import { useI18n } from '../../i18n'
import {
  formatAdaptiveMetricNumber,
  formatAdaptiveValue,
} from './gridOptimizerAdaptiveFormatters'

type AdaptiveParameter = NonNullable<OptimizerAdaptiveDiagnostics['top_parameters']>[number]
type AdaptiveMetricSummary = NonNullable<OptimizerAdaptiveDiagnostics['metric_summaries']>[number]

export function GridOptimizerAdaptiveParameterSection({
  parameters,
}: {
  parameters: AdaptiveParameter[]
}) {
  const { t } = useI18n()
  if (parameters.length === 0) return null

  return (
    <div className="border-b border-border/55 px-4 py-2.5">
      <div className="flex flex-wrap items-center gap-2">
        {parameters.map((param) => (
          <div
            key={param.id}
            className="inline-flex max-w-full items-center gap-2 rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.18)] px-2.5 py-1.5 text-xs"
          >
            <span className="truncate font-medium text-foreground">{param.title || param.id}</span>
            <span className="text-muted-foreground">{t('scan.adaptive.best')}</span>
            <span className="truncate text-foreground/86">{formatAdaptiveValue(param.best_value)}</span>
            <span className="text-muted-foreground">{t('scan.adaptive.range')} {param.score_range.toFixed(2)}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

export function GridOptimizerAdaptiveMetricSection({
  metrics,
}: {
  metrics: AdaptiveMetricSummary[]
}) {
  const { t } = useI18n()
  if (metrics.length === 0) return null

  return (
    <div className="border-b border-border/55 px-4 py-2.5">
      <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
        {metrics.map((metric) => (
          <div
            key={metric.id}
            className="min-w-0 rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.14)] px-2.5 py-2 text-xs"
          >
            <div className="truncate font-medium text-foreground">{metric.title || metric.id}</div>
            <div className="mt-1 flex flex-wrap gap-x-2 gap-y-1 text-muted-foreground">
              <span>{t('scan.adaptive.mean')} {formatAdaptiveMetricNumber(metric.mean)}</span>
              <span>{t('scan.adaptive.median')} {formatAdaptiveMetricNumber(metric.median)}</span>
              <span>
                p10-p90 {formatAdaptiveMetricNumber(metric.p10)}..{formatAdaptiveMetricNumber(metric.p90)}
              </span>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
