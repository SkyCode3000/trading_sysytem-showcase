import { useId, type InputHTMLAttributes, type ReactNode } from 'react'
import { cn } from '../../lib/cn'

type SwitchProps = Omit<
  InputHTMLAttributes<HTMLInputElement>,
  'type' | 'size' | 'checked' | 'onChange'
> & {
  checked: boolean
  onChange: (checked: boolean) => void
  label?: ReactNode
  className?: string
  labelClassName?: string
}

export default function Switch({
  checked,
  onChange,
  disabled = false,
  label,
  id,
  className,
  labelClassName,
  ...props
}: SwitchProps) {
  const autoId = useId()
  const inputId = id ?? autoId

  return (
    <label
      htmlFor={inputId}
      className={cn(
        'inline-flex items-center gap-2.5',
        disabled ? 'cursor-not-allowed opacity-70' : 'cursor-pointer',
        className,
      )}
    >
      {label ? <span className={cn('text-sm text-foreground', labelClassName)}>{label}</span> : null}
      <span className="relative inline-flex h-5 w-9 shrink-0 items-center">
        <input
          {...props}
          id={inputId}
          type="checkbox"
          checked={checked}
          disabled={disabled}
          onChange={(event) => onChange(event.target.checked)}
          className="sr-only"
        />
        <span
          className={cn(
            'h-5 w-9 rounded-full border transition-colors duration-150',
            checked
              ? 'border-primary/38 bg-[linear-gradient(135deg,hsl(var(--primary)/0.88),hsl(var(--tv-blue)/0.76))]'
              : 'border-border/85 bg-[hsl(var(--surface-soft)/0.78)]',
          )}
          aria-hidden="true"
        />
        <span
          className={cn(
            'absolute left-0.5 top-1/2 h-4 w-4 -translate-y-1/2 rounded-full bg-[hsl(var(--muted-foreground))] shadow-[0_2px_8px_hsl(var(--shadow)/0.2)] transition-transform duration-150',
            checked && 'translate-x-4 bg-[hsl(var(--primary-foreground))]',
          )}
          aria-hidden="true"
        />
      </span>
    </label>
  )
}
