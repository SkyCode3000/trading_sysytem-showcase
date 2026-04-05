import type { ChangeEvent, ReactNode } from 'react'

type NumericInputProps = {
  value: number
  onChange: (value: number) => void
  min?: number
  max?: number
  step?: number
  fallbackValue?: number
  showStepper?: boolean
  stepperVisibility?: 'hover' | 'always'
  disabled?: boolean
  className?: string
  inputClassName?: string
  align?: 'left' | 'center' | 'right'
}

const getStepPrecision = (step: number) => {
  const text = step.toString()
  if (text.includes('e-')) {
    const [, exponent] = text.split('e-')
    return Number(exponent) || 0
  }
  const [, decimals] = text.split('.')
  return decimals ? decimals.length : 0
}

const clampNumber = (value: number, min?: number, max?: number) => {
  let next = value
  if (min !== undefined) next = Math.max(next, min)
  if (max !== undefined) next = Math.min(next, max)
  return next
}

const normalizeStep = (value: number, step: number) => {
  const precision = getStepPrecision(step)
  if (!precision) return value
  return Number(value.toFixed(precision))
}

export function NumericInput({
  value,
  onChange,
  min,
  max,
  step = 1,
  fallbackValue,
  showStepper = true,
  stepperVisibility = 'hover',
  disabled = false,
  className = '',
  inputClassName = '',
  align = 'left',
}: NumericInputProps) {
  const alignClass =
    align === 'left' ? 'text-left' : align === 'center' ? 'text-center' : 'text-right'

  const applyStep = (direction: number) => {
    if (disabled) return
    const base = Number.isFinite(value) ? value : min ?? 0
    const next = normalizeStep(base + step * direction, step)
    onChange(clampNumber(next, min, max))
  }

  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    const raw = event.target.value
    const parsed = raw === '' ? NaN : Number(raw)
    if (Number.isNaN(parsed)) {
      onChange(fallbackValue ?? min ?? 0)
      return
    }
    onChange(clampNumber(parsed, min, max))
  }

  const stepperClasses = !showStepper
    ? 'hidden'
    : stepperVisibility === 'always'
      ? 'opacity-100'
      : 'opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 pointer-events-none group-hover:pointer-events-auto group-focus-within:pointer-events-auto'

  return (
    <div
      className={`group inline-flex h-8 items-stretch overflow-hidden rounded-[6px] border shadow-[inset_0_1px_0_0_hsl(var(--foreground)/0.06)] ${
        disabled
          ? 'border-[hsl(var(--border))] bg-[hsl(var(--muted))]'
          : 'border-[hsl(var(--border))] bg-[hsl(var(--accent))]'
      } ${className}`}
    >
      <input
        type="number"
        value={Number.isFinite(value) ? value : ''}
        min={min}
        max={max}
        step={step}
        disabled={disabled}
        onChange={handleChange}
        className={`tv-number-input h-full w-full bg-transparent px-2.5 text-[13px] leading-none ${
          disabled
            ? 'text-[hsl(var(--muted-foreground))] cursor-not-allowed'
            : 'text-[hsl(var(--foreground))]'
        } ${alignClass} focus:outline-none focus-visible:ring-0 focus-visible:ring-offset-0 ${inputClassName}`}
      />
      <div
        className={`flex w-7 flex-col divide-y divide-[hsl(var(--border))] border-l border-[hsl(var(--border))] bg-[hsl(var(--surface-soft)/0.92)] ${stepperClasses}`}
      >
        <button
          type="button"
          onClick={() => applyStep(1)}
          disabled={disabled}
          aria-label="Increase value"
          className="flex flex-1 items-center justify-center text-[hsl(var(--muted-foreground))] transition-colors hover:bg-[hsl(var(--accent))] hover:text-[hsl(var(--foreground))] active:bg-[hsl(var(--accent))] disabled:cursor-not-allowed disabled:opacity-60"
        >
          <svg viewBox="0 0 10 6" className="h-2 w-2" fill="none">
            <path d="M1 5L5 1L9 5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
        <button
          type="button"
          onClick={() => applyStep(-1)}
          disabled={disabled}
          aria-label="Decrease value"
          className="flex flex-1 items-center justify-center text-[hsl(var(--muted-foreground))] transition-colors hover:bg-[hsl(var(--accent))] hover:text-[hsl(var(--foreground))] active:bg-[hsl(var(--accent))] disabled:cursor-not-allowed disabled:opacity-60"
        >
          <svg viewBox="0 0 10 6" className="h-2 w-2" fill="none">
            <path d="M1 1L5 5L9 1" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      </div>
    </div>
  )
}

type SettingsCheckboxProps = {
  checked: boolean
  onChange: (checked: boolean) => void
  disabled?: boolean
  className?: string
  labelClassName?: string
  children: ReactNode
}

export function SettingsCheckbox({
  checked,
  onChange,
  disabled = false,
  className = '',
  labelClassName = '',
  children,
}: SettingsCheckboxProps) {
  const labelTone = disabled
    ? 'text-[hsl(var(--muted-foreground))]'
    : 'text-[hsl(var(--foreground))]'
  const boxTone = disabled
    ? 'border-[hsl(var(--border))] bg-[hsl(var(--muted))]'
    : checked
      ? 'border-[hsl(var(--primary))] bg-[hsl(var(--primary))]'
      : 'border-[hsl(var(--border))] bg-[hsl(var(--accent))]'
  const checkTone = checked
    ? 'text-[hsl(var(--primary-foreground))] opacity-100'
    : 'text-transparent opacity-0'

  return (
    <label className={`flex items-center gap-2 cursor-pointer select-none ${className}`}>
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        disabled={disabled}
        className="sr-only"
      />
      <span className={`flex h-[16px] w-[16px] items-center justify-center rounded-[3px] border ${boxTone}`}>
        <svg
          viewBox="0 0 12 10"
          className={`h-[10px] w-[10px] ${checkTone}`}
        >
          <path
            d="M1 5l3 3 7-7"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
          />
        </svg>
      </span>
      <span className={`text-[13px] ${labelTone} ${labelClassName}`}>{children}</span>
    </label>
  )
}
