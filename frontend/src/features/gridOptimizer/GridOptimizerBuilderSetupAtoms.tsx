import type { ReactNode } from 'react'
import { cn } from '../../lib/cn'

type OptionChipButtonProps = {
  active: boolean
  onClick: () => void
  children: string
  className?: string
}

export function OptionChipButton({
  active,
  onClick,
  children,
  className,
}: OptionChipButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'inline-flex items-center justify-center rounded-[11px] border px-3 py-1.5 text-xs font-medium transition',
        active
          ? 'border-[hsl(var(--primary)/0.24)] bg-[hsl(var(--surface-soft)/0.92)] text-[hsl(var(--primary)/0.92)]'
          : 'border-border/80 bg-[hsl(var(--surface-soft)/0.24)] text-foreground/84 hover:border-primary/22 hover:text-foreground',
        className,
      )}
    >
      {children}
    </button>
  )
}

export function TinyMetaBadge({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-2 rounded-[11px] border border-border/70 bg-[hsl(var(--surface-soft)/0.3)] px-2.5 py-1 text-[11px] text-muted-foreground">
      {children}
    </span>
  )
}
