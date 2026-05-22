import type { OptimizerAdaptiveDiagnostics } from '../../lib/api'
import { useI18n } from '../../i18n'
import { formatOptimizerResultCount } from './gridOptimizerResultFormatters'
import { formatAdaptiveScorePct } from './gridOptimizerAdaptiveFormatters'
import { formatOptimizerAdaptiveLabel } from './gridOptimizerI18n'
import { GridOptimizerAdaptivePill } from './GridOptimizerAdaptivePill'

interface GridOptimizerAdaptiveScanBarProps {
  adaptiveDiagnostics: OptimizerAdaptiveDiagnostics
  effectiveEvaluatedConfigs: number
  totalConfigs: number
}

export default function GridOptimizerAdaptiveScanBar({
  adaptiveDiagnostics,
  effectiveEvaluatedConfigs,
  totalConfigs,
}: GridOptimizerAdaptiveScanBarProps) {
  const { t } = useI18n()
  const adaptiveQuality = adaptiveDiagnostics.quality ?? null
  const adaptiveProfile = adaptiveDiagnostics.profile ?? null
  const adaptiveHealth = adaptiveDiagnostics.health ?? null
  const generatedProfile = adaptiveProfile?.generated ?? null
  const adaptiveScanItems = [
    {
      label: t('scan.adaptive.evaluatedConfigs'),
      value:
        totalConfigs > 0
          ? `${formatOptimizerResultCount(effectiveEvaluatedConfigs)} / ${formatOptimizerResultCount(totalConfigs)}`
          : formatOptimizerResultCount(effectiveEvaluatedConfigs),
    },
    {
      label: t('scan.adaptive.inputCombos'),
      value: `${formatOptimizerResultCount(adaptiveDiagnostics.evaluated_input_combinations)} / ${formatOptimizerResultCount(adaptiveDiagnostics.total_input_combinations)}`,
    },
    {
      label: t('scan.adaptive.scout'),
      value: formatOptimizerResultCount(adaptiveDiagnostics.scout_input_combinations),
    },
    {
      label: t('scan.adaptive.focused'),
      value: formatOptimizerResultCount(adaptiveDiagnostics.focused_input_combinations),
    },
    {
      label: t('scan.adaptive.coverage'),
      value: `${adaptiveDiagnostics.coverage_pct.toFixed(2)}%`,
    },
    {
      label: t('scan.adaptive.seed'),
      value: String(adaptiveDiagnostics.seed),
    },
    ...(adaptiveProfile
      ? [
          {
            label: t('scan.adaptive.profile'),
            value: adaptiveProfile.used
              ? t('scan.adaptive.used')
              : generatedProfile
                ? t('scan.adaptive.generated')
                : t('scan.adaptive.skipped'),
          },
        ]
      : []),
    ...(adaptiveHealth
      ? [
          {
            label: t('scan.adaptive.health'),
            value: `${formatAdaptiveScorePct(adaptiveHealth.score)} ${formatOptimizerAdaptiveLabel(t, adaptiveHealth.state)}`,
          },
        ]
      : []),
    ...(adaptiveQuality
      ? [
          {
            label: t('scan.adaptive.confidence'),
            value: formatOptimizerAdaptiveLabel(t, adaptiveQuality.confidence),
          },
          {
            label: t('scan.adaptive.recommendation'),
            value: formatOptimizerAdaptiveLabel(t, adaptiveQuality.recommendation),
          },
        ]
      : []),
  ]

  return (
    <div className="border-b border-border/55 px-4 py-2.5">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="mr-1 font-semibold text-foreground">{t('scan.adaptive.scan')}</span>
        {adaptiveScanItems.map((item) => (
          <GridOptimizerAdaptivePill key={item.label} label={item.label} value={item.value} />
        ))}
      </div>
    </div>
  )
}
