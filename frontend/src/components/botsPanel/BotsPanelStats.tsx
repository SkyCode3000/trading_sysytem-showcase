import { cn } from '../../lib/cn'

type StatTone = 'positive' | 'negative'

type StatProps = {
  label: string
  value: string
  tone?: StatTone
}

export function InlineStat({ label, value, tone }: StatProps) {
  return (
    <div className="min-w-0">
      <div className="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
        {label}
      </div>
      <div
        className={cn(
          'mt-1 truncate text-[13px] font-semibold text-foreground',
          tone === 'positive' && 'text-[hsl(var(--tv-green))]',
          tone === 'negative' && 'text-[hsl(var(--tv-red))]',
        )}
      >
        {value}
      </div>
    </div>
  )
}

export function SummaryTile({ label, value, tone }: StatProps) {
  return (
    <div className="rounded-[14px] border border-border/70 bg-[hsl(var(--surface-soft)/0.2)] px-3 py-3">
      <div className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">{label}</div>
      <div
        className={cn(
          'mt-2 text-sm font-semibold text-foreground',
          tone === 'positive' && 'text-[hsl(var(--tv-green))]',
          tone === 'negative' && 'text-[hsl(var(--tv-red))]',
        )}
      >
        {value}
      </div>
    </div>
  )
}
