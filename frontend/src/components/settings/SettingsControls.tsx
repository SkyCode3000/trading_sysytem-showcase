import type { ChangeEvent, ReactNode } from 'react'
import Checkbox from '../ui/Checkbox'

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
  size?: 'sm' | 'md'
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
  size = 'md',
}: NumericInputProps) {
  const alignClass =
    align === 'left' ? 'text-left' : align === 'center' ? 'text-center' : 'text-right'
  const containerSizeClass = size === 'sm' ? 'h-8 rounded-[6px]' : 'h-10 rounded-lg'
  const inputSizeClass = size === 'sm' ? 'px-2.5 text-[13px]' : 'px-3 text-[13px]'
  const stepperSizeClass = size === 'sm' ? 'w-6' : 'w-7'
  const iconSizeClass = size === 'sm' ? 'h-[7px] w-[7px]' : 'h-2 w-2'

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
      className={`group relative z-0 inline-flex items-stretch overflow-hidden border shadow-[inset_0_1px_0_0_hsl(var(--foreground)/0.06)] transition-[border-color,box-shadow,background-color] ${
        disabled
          ? 'border-[hsl(var(--border))] bg-[hsl(var(--muted))]'
          : 'border-[hsl(var(--border))] bg-[hsl(var(--accent))] group-focus-within:z-[2] group-focus-within:border-[hsl(var(--primary)/0.52)] group-focus-within:bg-[hsl(var(--surface-soft)/0.98)] group-focus-within:shadow-[0_0_0_1px_hsl(var(--primary)/0.42),0_0_0_6px_hsl(var(--primary)/0.16),inset_0_1px_0_0_hsl(var(--foreground)/0.06)]'
      } ${containerSizeClass} ${className}`}
    >
      <input
        type="number"
        value={Number.isFinite(value) ? value : ''}
        min={min}
        max={max}
        step={step}
        disabled={disabled}
        onChange={handleChange}
        className={`tv-number-input h-full w-full bg-transparent leading-none ${
          disabled
            ? 'text-[hsl(var(--muted-foreground))] cursor-not-allowed'
            : 'text-[hsl(var(--foreground))] group-focus-within:bg-[hsl(var(--surface-soft)/0.98)]'
        } ${inputSizeClass} ${alignClass} focus:outline-none focus-visible:ring-0 focus-visible:ring-offset-0 ${inputClassName}`}
      />
      <div
        className={`flex ${stepperSizeClass} flex-col divide-y divide-[hsl(var(--border))] border-l border-[hsl(var(--border))] bg-[hsl(var(--surface-soft)/0.92)] transition-[background-color,border-color] group-focus-within:border-[hsl(var(--primary)/0.28)] group-focus-within:bg-[hsl(var(--surface-soft)/1)] ${stepperClasses}`}
      >
        <button
          type="button"
          onClick={() => applyStep(1)}
          disabled={disabled}
          aria-label="Increase value"
          className="flex flex-1 items-center justify-center text-[hsl(var(--muted-foreground))] transition-colors hover:bg-[hsl(var(--accent))] hover:text-[hsl(var(--foreground))] active:bg-[hsl(var(--accent))] disabled:cursor-not-allowed disabled:opacity-60"
        >
          <svg viewBox="0 0 10 6" className={iconSizeClass} fill="none">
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
          <svg viewBox="0 0 10 6" className={iconSizeClass} fill="none">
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
  layout?: 'inline' | 'card'
  className?: string
  labelClassName?: string
  children: ReactNode
}

const cardCheckboxClassName =
  'flex min-h-10 w-full rounded-lg border border-border/60 bg-[hsl(var(--surface-soft)/0.16)] px-3 py-2.5 text-left transition hover:border-[hsl(var(--primary)/0.18)] hover:bg-[hsl(var(--surface-soft)/0.24)]'

export function SettingsCheckbox({
  checked,
  onChange,
  disabled = false,
  layout = 'inline',
  className = '',
  labelClassName = '',
  children,
}: SettingsCheckboxProps) {
  return (
    <Checkbox
      checked={checked}
      onChange={onChange}
      disabled={disabled}
      label={children}
      className={`${layout === 'card' ? cardCheckboxClassName : ''} ${className}`}
      labelClassName={`${layout === 'card' ? 'text-[13px] leading-5' : ''} ${labelClassName}`}
    />
  )
}
