import type { ButtonHTMLAttributes } from 'react'
import { cn } from '../../lib/cn'

type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'subtle' | 'danger'
type ButtonSize = 'xs' | 'sm' | 'md'

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant
  size?: ButtonSize
}

const baseStyles =
  'inline-flex items-center justify-center gap-2 rounded transition-colors disabled:opacity-50 disabled:pointer-events-none'

const variantStyles: Record<ButtonVariant, string> = {
  primary: 'bg-primary text-primary-foreground hover:bg-primary/90',
  secondary: 'bg-secondary text-foreground hover:bg-secondary/80',
  outline: 'border border-border text-foreground hover:bg-secondary/50',
  ghost: 'text-muted-foreground hover:text-foreground hover:bg-secondary/50',
  subtle: 'bg-secondary/40 text-muted-foreground hover:text-foreground hover:bg-secondary/70',
  danger: 'bg-destructive/20 text-destructive hover:bg-destructive/30',
}

const sizeStyles: Record<ButtonSize, string> = {
  xs: 'text-xs px-2 py-1',
  sm: 'text-xs px-3 py-1.5',
  md: 'text-sm px-4 py-2',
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
