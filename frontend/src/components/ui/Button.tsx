import type { ButtonHTMLAttributes } from 'react'
import { cn } from '../../lib/cn'

type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'subtle' | 'danger'
type ButtonSize = 'xs' | 'sm' | 'md'

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant
  size?: ButtonSize
}

const baseStyles =
  'inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-lg font-medium leading-none tracking-[-0.01em] transition-all duration-200 disabled:pointer-events-none disabled:opacity-50'

const variantStyles: Record<ButtonVariant, string> = {
  primary:
    'border border-primary/24 bg-[linear-gradient(135deg,hsl(var(--primary)/0.88),hsl(var(--tv-blue)/0.78))] text-primary-foreground shadow-[0_10px_24px_hsl(var(--shadow)/0.26)] hover:-translate-y-[1px] hover:brightness-[1.03]',
  secondary:
    'border border-border/80 bg-[hsl(var(--surface-soft)/0.72)] text-foreground shadow-[inset_0_1px_0_hsl(0_0%_100%/0.03)] hover:border-border hover:bg-[hsl(var(--surface-soft)/0.84)]',
  outline:
    'border border-border/90 bg-background/20 text-foreground hover:border-border hover:bg-[hsl(var(--surface-soft)/0.5)]',
  ghost:
    'text-muted-foreground hover:bg-[hsl(var(--surface-soft)/0.5)] hover:text-foreground',
  subtle:
    'border border-transparent bg-[hsl(var(--surface-soft)/0.4)] text-muted-foreground hover:border-border/60 hover:bg-[hsl(var(--surface-soft)/0.52)] hover:text-foreground',
  danger:
    'border border-[hsl(var(--tv-red)/0.35)] bg-[hsl(var(--tv-red)/0.12)] text-destructive hover:bg-[hsl(var(--tv-red)/0.18)]',
}

const sizeStyles: Record<ButtonSize, string> = {
  xs: 'min-h-7 px-2.5 py-1.5 text-[11px]',
  sm: 'min-h-9 px-3.5 py-2 text-xs',
  md: 'min-h-11 px-5 py-2.5 text-sm',
}

export default function Button({
  variant = 'secondary',
  size = 'sm',
  className,
  type = 'button',
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      className={cn(baseStyles, variantStyles[variant], sizeStyles[size], className)}
      {...props}
    />
  )
}
