import type { ReactNode } from 'react'
import { cn } from '../../lib/cn'

export function StatTile({
  label,
  value,
  tone,
}: {
  label: string
  value: string
  tone?: 'positive' | 'negative'
}) {
  return (
    <div className="rounded-[16px] border border-border/70 bg-[hsl(var(--surface-soft)/0.22)] px-3.5 py-3.5">
      <div className="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">{label}</div>
      <div
        className={cn(
          'mt-2 text-[15px] font-semibold text-foreground',
          tone === 'positive' && 'text-[hsl(var(--tv-green))]',
          tone === 'negative' && 'text-[hsl(var(--tv-red))]',
        )}
      >
        {value}
      </div>
    </div>
  )
}

export function KeyValueRow({
  label,
  value,
}: {
  label: string
  value: string
}) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-border/55 py-2 last:border-b-0">
      <span className="text-xs uppercase tracking-[0.12em] text-muted-foreground">{label}</span>
      <span className="max-w-[62%] truncate text-sm font-medium text-foreground">{value}</span>
    </div>
  )
}

export function TabButton({
  active,
  icon,
  label,
  onClick,
}: {
  active: boolean
  icon: ReactNode
  label: string
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-[11px] font-medium transition',
        active
          ? 'border-[hsl(var(--primary)/0.22)] bg-[hsl(var(--surface-soft)/0.8)] text-[hsl(var(--primary)/0.92)]'
          : 'border-border/75 bg-[hsl(var(--surface-soft)/0.24)] text-muted-foreground hover:border-border hover:text-foreground',
      )}
    >
      {icon}
      {label}
    </button>
  )
}

export function EmptyPanel({
  title,
  subtitle,
}: {
  title: string
  subtitle: string
}) {
  return (
    <div className="rounded-[16px] border border-dashed border-border/70 bg-[hsl(var(--surface-soft)/0.12)] px-4 py-10 text-center">
      <div className="text-sm font-semibold text-foreground">{title}</div>
      <div className="mt-1 text-xs text-muted-foreground">{subtitle}</div>
    </div>
  )
}
