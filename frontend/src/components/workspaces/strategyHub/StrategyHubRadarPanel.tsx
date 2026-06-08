import { Radar } from 'lucide-react'
import type { StrategyControlSnapshot } from '../../../lib/api'
import { cn } from '../../../lib/cn'
import { formatPercent, toneClassName } from './strategyHubModel'
import {
  formatOpportunityMetric,
  formatRadarTiming,
  radarToneForStatus,
} from './strategyHubRadarModel'

export function StrategyHubRadarPanel({
  radar,
}: {
  radar: StrategyControlSnapshot['opportunity_radar']
}) {
  const bestOpportunity = radar.best_opportunity
  const radarTone = radarToneForStatus(radar.status)
  const radarTiming = formatRadarTiming(radar.status === 'running' ? null : radar.next_run_at)

  return (
    <div
      className={cn(
        'grid gap-2 rounded-lg border px-3 py-2 text-[11px] sm:grid-cols-[auto_minmax(0,1fr)]',
        toneClassName[radarTone],
      )}
      title={radar.detail}
    >
      <div className="flex items-center gap-1.5 font-semibold">
        <Radar size={12} />
        <span>{radar.label}</span>
      </div>
      <div className="flex min-w-0 flex-wrap gap-1.5 sm:justify-end">
        {radar.action_mode ? (
          <span className="rounded-full border border-current/25 px-2 py-0.5">
            {radar.action_mode}
          </span>
        ) : null}
        <span className="rounded-full border border-current/25 px-2 py-0.5">
          exact {radar.requires_exact_verification ? 'gate' : 'manual'}
        </span>
        {radarTiming ? (
          <span className="rounded-full border border-current/25 px-2 py-0.5">
            next {radarTiming}
          </span>
        ) : null}
      </div>
      {bestOpportunity ? (
        <div className="min-w-0 space-y-1.5 sm:col-span-2">
          <div className="flex flex-wrap items-center gap-1.5 text-foreground">
            <span className="font-semibold">
              {bestOpportunity.symbol} / {bestOpportunity.timeframe}
            </span>
            <span className="rounded-full border border-current/20 px-2 py-0.5 text-[10px]">
              {formatOpportunityMetric(bestOpportunity.score, bestOpportunity.score_metric)}
            </span>
            <span className="rounded-full border border-current/20 px-2 py-0.5 text-[10px]">
              health {formatPercent(bestOpportunity.health_score)}
            </span>
            <span className="rounded-full border border-current/20 px-2 py-0.5 text-[10px]">
              {bestOpportunity.num_trades} trades
            </span>
            <span className="rounded-full border border-current/20 px-2 py-0.5 text-[10px]">
              DD {bestOpportunity.max_drawdown_pct.toFixed(1)}%
            </span>
          </div>
          {bestOpportunity.inputs.length > 0 ? (
            <div className="flex flex-wrap gap-1.5 text-muted-foreground">
              {bestOpportunity.inputs.slice(0, 4).map((input) => (
                <span
                  key={input.id}
                  className="max-w-full truncate rounded-full border border-border/45 bg-[hsl(var(--surface-soft)/0.20)] px-2 py-0.5 text-[10px]"
                  title={`${input.id}: ${input.value}`}
                >
                  {input.id}: {input.value}
                </span>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
