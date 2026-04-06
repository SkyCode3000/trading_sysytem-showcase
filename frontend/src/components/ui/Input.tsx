import { forwardRef, type InputHTMLAttributes } from 'react'
import { cn } from '../../lib/cn'

type InputVariant = 'default' | 'surface'
type InputSize = 'sm' | 'md'

type InputProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'size'> & {
  variant?: InputVariant
  size?: InputSize
}

const variantStyles: Record<InputVariant, string> = {
  default: 'bg-[hsl(var(--surface-soft)/0.68)]',
  surface: 'bg-background/60',
}

const sizeStyles: Record<InputSize, string> = {
  sm: 'px-3 py-2 text-sm',
  md: 'px-3.5 py-2.5 text-sm',
}

const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  {
    className,
    variant = 'default',
    size = 'md',
    ...props
  },
  ref
) {
  return (
    <input
      ref={ref}
      className={cn(
        'w-full rounded-xl border border-border/85 text-foreground outline-none transition-colors placeholder:text-muted-foreground/70 focus-visible:border-primary/40 focus-visible:ring-2 focus-visible:ring-primary/60 focus-visible:ring-offset-2 focus-visible:ring-offset-background',
        variantStyles[variant],
        sizeStyles[size],
        className
      )}
      {...props}
    />
  )
})

export default Input
