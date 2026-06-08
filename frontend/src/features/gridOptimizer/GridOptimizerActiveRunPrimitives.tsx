import { cn } from '../../lib/cn'

export function MetricTile({
  label,
  value,
  accent,
}: {
  label: string
  value: string
  accent?: boolean
}) {
  return (
    <div className="rounded-[14px] border border-border/55 bg-[hsl(var(--surface-soft)/0.12)] px-3 py-3">
      <div className="text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
        {label}
      </div>
      <div
        className={cn(
          'mt-1.5 min-w-0 truncate text-sm font-semibold text-foreground',
          accent && 'text-[hsl(var(--primary)/0.95)]',
        )}
      >
        {value}
      </div>
    </div>
  )
}

export function ProgressBar({
  value,
  className,
}: {
  value: number
  className?: string
}) {
  return (
    <div className={cn('h-2 overflow-hidden rounded-full bg-[hsl(var(--surface-soft)/0.42)]', className)}>
      <div
        className="h-full rounded-full bg-[linear-gradient(90deg,hsl(var(--tv-blue)),hsl(var(--primary)))] transition-[width] duration-700 ease-out"
        style={{ width: `${Math.max(0, Math.min(100, value))}%` }}
      />
    </div>
  )
}

export function DetailTile({
  label,
  value,
  detail,
}: {
  label: string
  value: string
  detail: string
}) {
  return (
    <div className="min-w-0 rounded-[12px] border border-border/50 bg-[hsl(var(--surface-soft)/0.1)] px-3 py-2.5">
      <div className="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
        {label}
      </div>
      <div className="mt-1 truncate text-sm font-semibold text-foreground">{value}</div>
      <div className="mt-0.5 truncate text-xs text-muted-foreground">{detail}</div>
    </div>
  )
}

export function InfoRow({
  label,
  value,
}: {
  label: string
  value: string
}) {
  return (
    <div className="flex items-start justify-between gap-4 border-b border-border/35 py-3 last:border-b-0">
      <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
        {label}
      </span>
      <span className="min-w-0 text-right text-sm font-semibold text-foreground">
        {value}
      </span>
    </div>
  )
}
