import { Palette } from 'lucide-react'
import { useRef } from 'react'
import { cn } from '../../lib/cn'

type ColorInputProps = {
  value: string
  onChange: (value: string) => void
  disabled?: boolean
  className?: string
  swatchClassName?: string
  ariaLabel?: string
}

export default function ColorInput({
  value,
  onChange,
  disabled = false,
  className,
  swatchClassName,
  ariaLabel = 'Select color',
}: ColorInputProps) {
  const inputRef = useRef<HTMLInputElement | null>(null)

  return (
    <>
      <button
        type="button"
        disabled={disabled}
        aria-label={ariaLabel}
        onClick={() => inputRef.current?.click()}
        className={cn(
          'flex h-10 w-full items-center gap-3 rounded-xl border border-border/85 bg-[hsl(var(--surface-soft)/0.68)] px-3 text-sm text-foreground transition-colors shadow-[inset_0_1px_0_0_hsl(var(--foreground)/0.06)] hover:border-primary/25 focus-visible:border-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-60',
          className,
        )}
      >
        <span
          className={cn(
            'h-5 w-5 shrink-0 rounded-md border border-border/80 shadow-[inset_0_1px_0_hsl(0_0%_100%/0.12)]',
            swatchClassName,
          )}
          style={{ backgroundColor: value }}
        />
        <span className="min-w-0 flex-1 truncate font-mono text-[13px] uppercase tracking-[0.04em]">
          {value}
        </span>
        <Palette size={14} className="shrink-0 text-muted-foreground" />
      </button>
      <input
        ref={inputRef}
        type="color"
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
      />
    </>
  )
}
