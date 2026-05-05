import type { OptimizerAdaptiveDiagnostics } from '../../lib/api'
import { formatOptimizerResultCount } from './gridOptimizerResultFormatters'
import {
  formatAdaptiveQualityLabel,
  formatAdaptiveScorePct,
} from './gridOptimizerAdaptiveFormatters'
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
  const adaptiveQuality = adaptiveDiagnostics.quality ?? null
  const adaptiveProfile = adaptiveDiagnostics.profile ?? null
  const adaptiveHealth = adaptiveDiagnostics.health ?? null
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
    <div className="border-b border-border/55 px-4 py-2.5">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="mr-1 font-semibold text-foreground">Adaptive scan</span>
        {adaptiveScanItems.map((item) => (
          <GridOptimizerAdaptivePill key={item.label} label={item.label} value={item.value} />
        ))}
      </div>
    </div>
  )
}
