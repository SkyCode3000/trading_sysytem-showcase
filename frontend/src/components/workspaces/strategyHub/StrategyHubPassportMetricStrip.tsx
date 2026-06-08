import { formatCount, formatPercent } from './strategyHubModel'

export function StrategyHubPassportMetricStrip({
  botsTotal,
  evidenceSlots,
  healthScore,
  runningBots,
  scanStatus,
}: {
  botsTotal: number
  evidenceSlots?: number | null
  healthScore?: number | null
  runningBots: number
  scanStatus?: string | null
}) {
  return (
    <div className="grid grid-cols-2 gap-px border-y border-border/45 bg-border/35 text-xs min-[520px]:grid-cols-4">
      <div className="bg-[hsl(var(--surface)/0.74)] px-4 py-3">
        <div className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
          Health
        </div>
        <div className="mt-1 font-semibold text-foreground">
          {formatPercent(healthScore)}
        </div>
      </div>
      <div className="bg-[hsl(var(--surface)/0.74)] px-4 py-3">
        <div className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
          Scan
        </div>
        <div className="mt-1 truncate font-semibold text-foreground">
          {scanStatus ?? '-'}
        </div>
      </div>
      <div className="bg-[hsl(var(--surface)/0.74)] px-4 py-3">
        <div className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
          Evidence
        </div>
        <div className="mt-1 font-semibold text-foreground">
          {formatCount(evidenceSlots)}
        </div>
      </div>
      <div className="bg-[hsl(var(--surface)/0.74)] px-4 py-3">
        <div className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
          Bots
        </div>
        <div className="mt-1 font-semibold text-foreground">
          {runningBots}/{botsTotal}
        </div>
      </div>
    </div>
  )
}
