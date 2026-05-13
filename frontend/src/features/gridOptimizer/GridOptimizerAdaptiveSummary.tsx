import { ChevronDown, ChevronRight } from 'lucide-react'
import type { OptimizerAdaptiveDiagnostics } from '../../lib/api'
import { formatAdaptiveQualityLabel, formatAdaptiveScorePct } from './gridOptimizerAdaptiveFormatters'
import {
  GridOptimizerAdaptiveMetricSection,
  GridOptimizerAdaptiveParameterSection,
} from './GridOptimizerAdaptiveBreakdownSections'
import GridOptimizerAdaptiveScanBar from './GridOptimizerAdaptiveScanBar'
import { GridOptimizerAdaptivePill } from './GridOptimizerAdaptivePill'
import {
  GridOptimizerAdaptiveHealthSection,
  GridOptimizerAdaptiveProfileSection,
  GridOptimizerAdaptiveQualitySection,
} from './GridOptimizerAdaptiveSignalSections'

type GridOptimizerAdaptiveSummaryProps = {
  adaptiveDiagnostics: OptimizerAdaptiveDiagnostics | null | undefined
  effectiveEvaluatedConfigs: number
  totalConfigs: number
  collapsed?: boolean
  onToggleCollapsed?: () => void
}

export default function GridOptimizerAdaptiveSummary({
  adaptiveDiagnostics,
  effectiveEvaluatedConfigs,
  totalConfigs,
  collapsed = false,
  onToggleCollapsed,
}: GridOptimizerAdaptiveSummaryProps) {
  if (!adaptiveDiagnostics) return null

  const health = adaptiveDiagnostics.health ?? null
  const profile = adaptiveDiagnostics.profile ?? null
  const profileLabel = profile?.used ? 'Used' : profile?.generated ? 'Generated' : profile?.compatible ? 'Ready' : 'Skipped'

  return (
    <section className="border-b border-border/55 px-3 py-2">
      <button
        type="button"
        onClick={onToggleCollapsed}
        className="flex w-full flex-wrap items-center gap-2 rounded-xl border border-border/55 bg-[hsl(var(--surface-soft)/0.08)] px-2.5 py-2 text-left transition hover:border-border/75 hover:bg-[hsl(var(--surface-soft)/0.13)]"
      >
        <span className="mr-1 inline-flex items-center gap-1.5 text-xs font-semibold text-foreground">
          {collapsed ? <ChevronRight size={13} /> : <ChevronDown size={13} />}
          Adaptive diagnostics
        </span>
        <GridOptimizerAdaptivePill
          label="coverage"
          value={`${adaptiveDiagnostics.coverage_pct.toFixed(2)}%`}
        />
        <GridOptimizerAdaptivePill
          label="evaluated"
          value={`${effectiveEvaluatedConfigs.toLocaleString()} / ${totalConfigs.toLocaleString()}`}
        />
        {health ? (
          <GridOptimizerAdaptivePill
            label="health"
            value={`${formatAdaptiveScorePct(health.score)} ${formatAdaptiveQualityLabel(health.state)}`}
          />
        ) : null}
        {profile ? <GridOptimizerAdaptivePill label="profile" value={profileLabel} /> : null}
        <span className="ml-auto text-[11px] text-muted-foreground">
          {collapsed ? 'Show details' : 'Hide details'}
        </span>
      </button>

      {!collapsed && (
        <div className="mt-2 overflow-hidden rounded-xl border border-border/45 bg-[hsl(var(--surface-soft)/0.05)]">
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
        </div>
      )}
    </section>
  )
}
