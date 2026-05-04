import { Activity, Bot, Code2, Gauge } from 'lucide-react'
import type { StrategyControlSnapshot } from '../../lib/api'
import { cn } from '../../lib/cn'
import {
  compileTone,
  formatCount,
  formatPercent,
  healthTone,
  statClassName,
  toneClassName,
} from './strategyControlModel'

type StrategyControlStatsProps = {
  compact: boolean
  runningBots: number
  snapshot: StrategyControlSnapshot
}

export default function StrategyControlStats({
  compact,
  runningBots,
  snapshot,
}: StrategyControlStatsProps) {
  return (
    <>
      <div className="mt-3 flex flex-wrap gap-2">
        <div className={statClassName}>
          <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
            <Code2 size={12} />
            Compile
          </div>
          <div
            className={cn(
              'mt-1 inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium',
              toneClassName[compileTone(snapshot.compile.status)],
            )}
          >
            {snapshot.compile.status}
          </div>
        </div>
        <div className={statClassName}>
          <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
            <Gauge size={12} />
            Health
          </div>
          <div
            className={cn(
              'mt-1 inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium',
              toneClassName[healthTone(snapshot)],
            )}
          >
            {snapshot.latest_health
              ? `${formatPercent(snapshot.latest_health.health_score)} ${snapshot.latest_health.monitor_state}`
              : 'missing'}
          </div>
        </div>
        <div className={statClassName}>
          <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
            <Activity size={12} />
            Scan
          </div>
          <div className="mt-1 text-xs font-medium text-foreground">
            {snapshot.latest_optimizer_run
              ? `${snapshot.latest_optimizer_run.status} / ${formatCount(snapshot.latest_optimizer_run.total_configs)}`
              : 'no run'}
          </div>
        </div>
        <div className={statClassName}>
          <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
            <Bot size={12} />
            Bots
          </div>
          <div className="mt-1 text-xs font-medium text-foreground">
            {snapshot.bots.length} linked / {runningBots} running
          </div>
        </div>
      </div>

      {!compact && snapshot.latest_health ? (
        <div className="mt-3 grid gap-2 text-xs sm:grid-cols-3">
          {[
            ['Short', snapshot.latest_health.short_health],
            ['Mid', snapshot.latest_health.mid_health],
            ['Long', snapshot.latest_health.long_health],
          ].map(([label, value]) => (
            <div key={label} className="rounded-lg border border-border/50 bg-[hsl(var(--surface)/0.28)] px-3 py-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-muted-foreground">{label}</span>
                <span className="font-medium text-foreground">
                  {typeof value === 'number' ? formatPercent(value) : '-'}
                </span>
              </div>
            </div>
          ))}
        </div>
      ) : null}
    </>
  )
}
