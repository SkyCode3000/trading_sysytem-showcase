import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { cn } from '../../lib/cn'

type IconButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  icon: ReactNode
}

export default function IconButton({ icon, className, ...props }: IconButtonProps) {
  return (
    <button
      type="button"
      className={cn(
        'inline-flex h-10 w-10 items-center justify-center rounded-2xl border border-border/80 bg-[hsl(var(--surface-soft)/0.72)] text-muted-foreground transition-all hover:border-primary/25 hover:bg-[hsl(var(--surface-soft)/0.9)] hover:text-foreground disabled:opacity-50',
        className
      )}
      {...props}
    >
      {icon}
    </button>
  )
}
