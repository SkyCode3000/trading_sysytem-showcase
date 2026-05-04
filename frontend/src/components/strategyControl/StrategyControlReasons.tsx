import { AlertTriangle } from 'lucide-react'

type StrategyControlReasonsProps = {
  reasons: string[]
}

export default function StrategyControlReasons({
  reasons,
}: StrategyControlReasonsProps) {
  if (reasons.length === 0) return null

  return (
    <div className="mt-3 flex flex-wrap gap-2">
      {reasons.map((reason) => (
        <span
          key={reason}
          className="inline-flex min-h-7 max-w-full items-center gap-1.5 truncate rounded-full border border-border/60 bg-[hsl(var(--surface)/0.32)] px-3 py-1 text-[11px] text-muted-foreground sm:max-w-[520px]"
          title={reason}
        >
          <AlertTriangle size={12} className="shrink-0" />
          <span className="truncate">{reason}</span>
        </span>
      ))}
    </div>
  )
}
