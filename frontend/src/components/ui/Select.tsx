import type { SelectHTMLAttributes } from 'react'
import { cn } from '../../lib/cn'

export default function Select({ className, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      className={cn(
        'rounded-xl border border-border/85 bg-[hsl(var(--surface-soft)/0.68)] px-3.5 py-2.5 text-sm text-foreground outline-none transition-colors focus-visible:border-primary/40 focus-visible:ring-2 focus-visible:ring-primary/60 focus-visible:ring-offset-2 focus-visible:ring-offset-background',
        className
      )}
      {...props}
    />
  )
}
