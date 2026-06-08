import { AlertTriangle } from 'lucide-react'
import type { StrategyControlSnapshot } from '../../../lib/api'
import { cn } from '../../../lib/cn'
import { stageTone, toneClassName } from './strategyHubModel'
import { StrategyHubRadarPanel } from './StrategyHubRadarPanel'

export function StrategyHubPassportBody({
  decisionReason,
  passport,
  radar,
  reasons,
}: {
  decisionReason?: string | null
  passport?: StrategyControlSnapshot['passport']
  radar?: StrategyControlSnapshot['opportunity_radar']
  reasons: string[]
}) {
  return (
    <div className="flex flex-1 flex-col gap-3 px-4 py-4">
      <div className="grid grid-cols-5 gap-1.5">
        {(passport?.stages ?? []).slice(0, 5).map((stage) => (
          <div
            key={stage.id}
            className={cn(
              'min-h-14 rounded-lg border px-2 py-2 text-center',
              toneClassName[stageTone(stage.status)],
            )}
            title={stage.detail}
          >
            <div className="truncate text-[11px] font-semibold">{stage.label}</div>
            <div className="mt-1 truncate text-[10px] uppercase tracking-[0.08em] opacity-75">
              {stage.status}
            </div>
          </div>
        ))}
        {!passport ? (
          <div className="col-span-5 rounded-lg border border-border/55 bg-[hsl(var(--surface-soft)/0.18)] px-3 py-3 text-xs text-muted-foreground">
            Checking passport state...
          </div>
        ) : null}
      </div>

      <div className="min-h-10 text-xs leading-5 text-muted-foreground">
        {passport?.reason ?? decisionReason ?? 'Strategy passport is being prepared.'}
      </div>

      {reasons.length > 0 ? (
        <div className="flex flex-wrap gap-1.5">
          {reasons.map((reason) => (
            <span
              key={reason}
              className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-border/60 bg-[hsl(var(--surface-soft)/0.24)] px-2 py-1 text-[11px] text-muted-foreground"
              title={reason}
            >
              <AlertTriangle size={11} className="shrink-0" />
              <span className="truncate">{reason}</span>
            </span>
          ))}
        </div>
      ) : null}

      {radar ? <StrategyHubRadarPanel radar={radar} /> : null}
    </div>
  )
}
