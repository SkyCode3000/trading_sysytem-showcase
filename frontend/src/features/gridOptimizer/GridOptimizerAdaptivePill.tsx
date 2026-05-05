import type { ReactNode } from 'react'

export function GridOptimizerAdaptivePill({
  label,
  value,
  strong,
}: {
  label?: ReactNode
  value: ReactNode
  strong?: boolean
}) {
  return (
    <span className="inline-flex min-h-7 max-w-full items-center gap-1.5 rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.14)] px-2.5 text-muted-foreground">
      {label ? <span>{label}</span> : null}
      <span className={strong ? 'font-semibold text-foreground' : 'font-medium text-foreground/88'}>
        {value}
      </span>
    </span>
  )
}

export function GridOptimizerAdaptiveReasons({ reasons }: { reasons?: string[] | null }) {
  return (
    <div className="min-w-0 text-xs leading-5 text-muted-foreground">
      {(reasons ?? []).slice(0, 2).map((reason) => (
        <div key={reason} className="truncate">
          {reason}
        </div>
      ))}
    </div>
  )
}
