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
  surface: 'bg-[hsl(var(--surface-soft)/0.5)]',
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
        'relative z-0 w-full rounded-lg border border-border/85 text-foreground outline-none shadow-[inset_0_1px_0_0_hsl(var(--foreground)/0.04)] transition-[border-color,box-shadow,background-color] placeholder:text-muted-foreground/70 focus:z-[2] focus:border-[hsl(var(--primary)/0.34)] focus:bg-[hsl(var(--surface-soft)/0.74)] focus:ring-0 focus:ring-offset-0 focus:shadow-[0_0_0_1px_hsl(var(--primary)/0.2),0_0_0_3px_hsl(var(--primary)/0.08),inset_0_1px_0_0_hsl(var(--foreground)/0.04)] focus-visible:z-[2] focus-visible:border-[hsl(var(--primary)/0.34)] focus-visible:bg-[hsl(var(--surface-soft)/0.74)] focus-visible:ring-0 focus-visible:ring-offset-0 focus-visible:shadow-[0_0_0_1px_hsl(var(--primary)/0.2),0_0_0_3px_hsl(var(--primary)/0.08),inset_0_1px_0_0_hsl(var(--foreground)/0.04)]',
        variantStyles[variant],
        sizeStyles[size],
        className
      )}
      {...props}
    />
  )
})

export default Input
