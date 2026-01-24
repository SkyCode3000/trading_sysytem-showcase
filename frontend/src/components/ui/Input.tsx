import type { InputHTMLAttributes } from 'react'
import { cn } from '../../lib/cn'

type InputVariant = 'default' | 'surface'
type InputSize = 'sm' | 'md'

type InputProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'size'> & {
  variant?: InputVariant
  size?: InputSize
}

const variantStyles: Record<InputVariant, string> = {
  default: 'bg-secondary',
  surface: 'bg-background',
}

const sizeStyles: Record<InputSize, string> = {
  sm: 'text-sm px-2 py-1',
  md: 'text-sm px-3 py-2',
}

export default function Input({
  className,
  variant = 'default',
  size = 'md',
  ...props
}: InputProps) {
  return (
    <input
      className={cn(
        'w-full rounded border border-border outline-none focus-visible:ring-2 focus-visible:ring-primary/60 focus-visible:ring-offset-2 focus-visible:ring-offset-background',
        variantStyles[variant],
        sizeStyles[size],
        className
      )}
      {...props}
    />
  )
}
