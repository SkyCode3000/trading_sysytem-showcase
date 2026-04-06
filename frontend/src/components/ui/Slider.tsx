import type { CSSProperties } from 'react'
import { cn } from '../../lib/cn'

type SliderProps = {
  value: number
  min?: number
  max?: number
  step?: number
  onChange: (value: number) => void
  disabled?: boolean
  className?: string
  trackClassName?: string
  fillClassName?: string
  thumbClassName?: string
  trackStyle?: CSSProperties
  fillStyle?: CSSProperties
  thumbStyle?: CSSProperties
  ariaLabel?: string
}

export default function Slider({
  value,
  min = 0,
  max = 100,
  step = 1,
  onChange,
  disabled = false,
  className,
  trackClassName,
  fillClassName,
  thumbClassName,
  trackStyle,
  fillStyle,
  thumbStyle,
  ariaLabel = 'Slider',
}: SliderProps) {
  const clampedValue = Math.max(min, Math.min(max, value))
  const progress = max === min ? 0 : ((clampedValue - min) / (max - min)) * 100

  return (
    <div className={cn('relative h-4 w-full', className)}>
      <div
        className={cn(
          'absolute left-0 right-0 top-1/2 h-2 -translate-y-1/2 rounded-full bg-[hsl(var(--muted))]',
          trackClassName,
        )}
        style={trackStyle}
      />
      <div
        className={cn(
          'absolute left-0 top-1/2 h-2 -translate-y-1/2 rounded-full bg-[hsl(var(--primary))]',
          fillClassName,
        )}
        style={{ width: `${progress}%`, ...fillStyle }}
      />
      <div
        className={cn(
          'pointer-events-none absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border border-[hsl(var(--primary))] bg-[hsl(var(--panel-bg))] shadow-[0_0_0_1px_hsl(var(--shadow)/0.08)]',
          thumbClassName,
        )}
        style={{ left: `${progress}%`, ...thumbStyle }}
      />
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={clampedValue}
        disabled={disabled}
        aria-label={ariaLabel}
        onChange={(event) => onChange(Number(event.target.value))}
        className="absolute inset-0 cursor-pointer opacity-0 disabled:cursor-not-allowed"
      />
    </div>
  )
}
