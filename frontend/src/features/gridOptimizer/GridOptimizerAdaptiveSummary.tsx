import type { OptimizerAdaptiveDiagnostics } from '../../lib/api'
import {
  GridOptimizerAdaptiveMetricSection,
  GridOptimizerAdaptiveParameterSection,
} from './GridOptimizerAdaptiveBreakdownSections'
import GridOptimizerAdaptiveScanBar from './GridOptimizerAdaptiveScanBar'
import {
  GridOptimizerAdaptiveHealthSection,
  GridOptimizerAdaptiveProfileSection,
  GridOptimizerAdaptiveQualitySection,
} from './GridOptimizerAdaptiveSignalSections'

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

  return (
    <>
      <GridOptimizerAdaptiveScanBar
        adaptiveDiagnostics={adaptiveDiagnostics}
        effectiveEvaluatedConfigs={effectiveEvaluatedConfigs}
        totalConfigs={totalConfigs}
      />
      <GridOptimizerAdaptiveHealthSection health={adaptiveDiagnostics.health ?? null} />
      <GridOptimizerAdaptiveQualitySection quality={adaptiveDiagnostics.quality ?? null} />
      <GridOptimizerAdaptiveProfileSection profile={adaptiveDiagnostics.profile ?? null} />
      <GridOptimizerAdaptiveParameterSection
        parameters={adaptiveDiagnostics.top_parameters?.slice(0, 5) ?? []}
      />
      <GridOptimizerAdaptiveMetricSection
        metrics={adaptiveDiagnostics.metric_summaries?.slice(0, 6) ?? []}
      />
    </>
  )
}
