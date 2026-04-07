import { Check } from 'lucide-react'
import { useId, type InputHTMLAttributes, type ReactNode } from 'react'
import { cn } from '../../lib/cn'

type CheckboxProps = Omit<
  InputHTMLAttributes<HTMLInputElement>,
  'type' | 'size' | 'checked' | 'onChange'
> & {
  checked: boolean
  onChange: (checked: boolean) => void
  label?: ReactNode
  className?: string
  labelClassName?: string
  boxClassName?: string
}

export default function Checkbox({
  checked,
  onChange,
  disabled = false,
  label,
  id,
  className,
  labelClassName,
  boxClassName,
  ...props
}: CheckboxProps) {
  const autoId = useId()
  const inputId = id ?? autoId

  return (
    <label
      htmlFor={inputId}
      className={cn(
        'inline-flex select-none items-center gap-2.5',
        disabled ? 'cursor-not-allowed opacity-70' : 'cursor-pointer',
        className,
      )}
    >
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
          'flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-[4px] border transition-all duration-150',
          checked
            ? 'border-primary/42 bg-[linear-gradient(180deg,hsl(var(--primary)/0.88),hsl(var(--tv-blue)/0.76))] text-primary-foreground shadow-[0_4px_12px_hsl(var(--shadow)/0.18)]'
            : 'border-border/85 bg-[hsl(var(--surface-soft)/0.78)] text-transparent shadow-[inset_0_1px_0_hsl(var(--foreground)/0.04)]',
          disabled && 'shadow-none',
          boxClassName,
        )}
        aria-hidden="true"
      >
        <Check size={12} strokeWidth={2.8} />
      </span>
      {label ? (
        <span className={cn('text-sm text-foreground', labelClassName)}>{label}</span>
      ) : null}
    </label>
  )
}
