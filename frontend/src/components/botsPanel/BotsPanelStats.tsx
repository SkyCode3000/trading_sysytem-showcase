import { cn } from '../../lib/cn'

type StatTone = 'positive' | 'negative'

type StatProps = {
  label: string
  value: string
  tone?: StatTone
  className?: string
  valueClassName?: string
}

export function InlineStat({ label, value, tone, className, valueClassName }: StatProps) {
  return (
    <div className={cn('min-w-0', className)}>
      <div className="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
        {label}
      </div>
      <div
        className={cn(
          'mt-1 truncate text-[13px] font-semibold text-foreground',
          tone === 'positive' && 'text-[hsl(var(--tv-green))]',
          tone === 'negative' && 'text-[hsl(var(--tv-red))]',
          valueClassName,
        )}
      >
        {value}
      </div>
    </div>
  )
}

export function SummaryTile({ label, value, tone, className, valueClassName }: StatProps) {
  return (
    <div className={cn('rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.2)] px-3 py-3', className)}>
      <div className="truncate text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">{label}</div>
      <div
        className={cn(
          'mt-2 truncate text-sm font-semibold text-foreground',
          tone === 'positive' && 'text-[hsl(var(--tv-green))]',
          tone === 'negative' && 'text-[hsl(var(--tv-red))]',
          valueClassName,
        )}
      >
        {value}
      </div>
    </div>
  )
}
