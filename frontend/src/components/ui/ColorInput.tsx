import { Palette } from 'lucide-react'
import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import { cn } from '../../lib/cn'
import { normalizeHexColor } from '../../lib/colorUtils'
import ColorPickerPanel from './ColorPickerPanel'

type ColorInputProps = {
  value: string
  onChange: (value: string) => void
  disabled?: boolean
  className?: string
  swatchClassName?: string
  ariaLabel?: string
}

const POPOVER_WIDTH = 320
const POPOVER_HEIGHT = 312
const POPOVER_MARGIN = 8

export default function ColorInput({
  value,
  onChange,
  disabled = false,
  className,
  swatchClassName,
  ariaLabel = 'Select color',
}: ColorInputProps) {
  const rootRef = useRef<HTMLDivElement | null>(null)
  const buttonRef = useRef<HTMLButtonElement | null>(null)
  const popoverRef = useRef<HTMLDivElement | null>(null)
  const [open, setOpen] = useState(false)
  const [popoverStyle, setPopoverStyle] = useState<CSSProperties | null>(null)
  const normalizedValue = normalizeHexColor(value)

  const updatePopoverPosition = useCallback(() => {
    const rect = buttonRef.current?.getBoundingClientRect()
    if (!rect) return

    const width = Math.min(POPOVER_WIDTH, window.innerWidth - POPOVER_MARGIN * 2)
    const left = Math.min(
      Math.max(rect.right - width, POPOVER_MARGIN),
      window.innerWidth - width - POPOVER_MARGIN,
    )
    const opensUpward = rect.bottom + POPOVER_MARGIN + POPOVER_HEIGHT > window.innerHeight
    const preferredTop = opensUpward
      ? rect.top - POPOVER_MARGIN - POPOVER_HEIGHT
      : rect.bottom + POPOVER_MARGIN
    const top = Math.max(POPOVER_MARGIN, preferredTop)

    setPopoverStyle({
      position: 'fixed',
      top,
      left,
      width,
      zIndex: 70,
    })
  }, [])

  useEffect(() => {
    if (!open) return

    updatePopoverPosition()
    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Node
      if (rootRef.current?.contains(target)) return
      if (popoverRef.current?.contains(target)) return
      setOpen(false)
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }

    document.addEventListener('pointerdown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    window.addEventListener('resize', updatePopoverPosition)
    window.addEventListener('scroll', updatePopoverPosition, true)

    return () => {
      document.removeEventListener('pointerdown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener('resize', updatePopoverPosition)
      window.removeEventListener('scroll', updatePopoverPosition, true)
    }
  }, [open, updatePopoverPosition])

  const togglePicker = () => {
    if (disabled) return
    if (!open) updatePopoverPosition()
    setOpen((current) => !current)
  }

  return (
    <div ref={rootRef} className="relative w-full">
      <button
        ref={buttonRef}
        type="button"
        disabled={disabled}
        aria-label={ariaLabel}
        aria-expanded={open}
        onClick={togglePicker}
        className={cn(
          'flex h-10 w-full items-center gap-3 rounded-lg border border-border/85 bg-[hsl(var(--surface-soft)/0.68)] px-3 text-sm text-foreground transition-colors shadow-[inset_0_1px_0_0_hsl(var(--foreground)/0.06)] hover:border-primary/25 focus-visible:border-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-60',
          className,
        )}
      >
        <span
          className={cn(
            'h-5 w-5 shrink-0 rounded-md border border-border/80 shadow-[inset_0_1px_0_hsl(0_0%_100%/0.12)]',
            swatchClassName,
          )}
          style={{ backgroundColor: normalizedValue }}
        />
        <span className="min-w-0 flex-1 truncate font-mono text-[13px] uppercase tracking-[0.04em]">
          {normalizedValue}
        </span>
        <Palette size={14} className="shrink-0 text-muted-foreground" />
      </button>
      {open && popoverStyle
        ? createPortal(
            <div
              ref={popoverRef}
              data-popover-trigger
              style={popoverStyle}
              className="rounded-[10px] border border-border/90 bg-[hsl(var(--panel-bg))] p-3 text-foreground shadow-[0_18px_42px_hsl(var(--shadow)/0.38)] backdrop-blur-xl"
            >
              <ColorPickerPanel value={normalizedValue} onChange={onChange} disabled={disabled} />
            </div>,
          document.body,
        )
        : null}
    </div>
  )
}
