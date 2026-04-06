import type { ButtonHTMLAttributes } from 'react'
import { cn } from '../../lib/cn'

type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'subtle' | 'danger'
type ButtonSize = 'xs' | 'sm' | 'md'

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant
  size?: ButtonSize
}

const baseStyles =
  'inline-flex items-center justify-center gap-2 rounded-lg font-medium tracking-[-0.01em] transition-all duration-200 disabled:pointer-events-none disabled:opacity-50'

const variantStyles: Record<ButtonVariant, string> = {
  primary:
    'border border-primary/30 bg-[linear-gradient(135deg,hsl(var(--primary)),hsl(var(--tv-blue)))] text-primary-foreground shadow-[0_14px_30px_hsl(var(--shadow)/0.32)] hover:-translate-y-[1px] hover:brightness-105',
  secondary:
    'border border-border/80 bg-[hsl(var(--surface-soft)/0.75)] text-foreground shadow-[inset_0_1px_0_hsl(0_0%_100%/0.03)] hover:border-primary/20 hover:bg-[hsl(var(--surface-soft)/0.92)]',
  outline:
    'border border-border/90 bg-background/20 text-foreground hover:border-primary/30 hover:bg-[hsl(var(--surface-soft)/0.55)]',
  ghost:
    'text-muted-foreground hover:bg-[hsl(var(--surface-soft)/0.5)] hover:text-foreground',
  subtle:
    'border border-transparent bg-[hsl(var(--surface-soft)/0.45)] text-muted-foreground hover:border-border/70 hover:text-foreground',
  danger:
    'border border-[hsl(var(--tv-red)/0.35)] bg-[hsl(var(--tv-red)/0.12)] text-destructive hover:bg-[hsl(var(--tv-red)/0.18)]',
}

const sizeStyles: Record<ButtonSize, string> = {
  xs: 'px-2.5 py-1.5 text-[11px]',
  sm: 'px-3.5 py-2 text-xs',
  md: 'px-4.5 py-2.5 text-sm',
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
