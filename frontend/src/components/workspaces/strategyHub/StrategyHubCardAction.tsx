import type { ReactNode } from 'react'
import { cn } from '../../../lib/cn'

export type StrategyCardActionConfig = {
  key: string
  icon: ReactNode
  label: string
  onClick: () => void
  primary?: boolean
}

export function StrategyCardAction({
  icon,
  label,
  onClick,
  primary = false,
}: {
  icon: ReactNode
  label: string
  onClick: () => void
  primary?: boolean
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg border px-2 text-xs font-medium transition',
        primary
          ? 'border-[hsl(var(--primary)/0.24)] bg-[hsl(var(--primary)/0.10)] font-semibold text-[hsl(var(--primary)/0.95)] hover:bg-[hsl(var(--primary)/0.16)]'
          : 'border-border/65 bg-[hsl(var(--surface-soft)/0.20)] text-foreground hover:border-[hsl(var(--primary)/0.28)] hover:bg-[hsl(var(--surface-soft)/0.42)]',
      )}
    >
      {icon}
      {label}
    </button>
  )
}
