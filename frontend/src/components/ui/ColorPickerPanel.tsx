import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import {
  clampNumber,
  hexToRgbColor,
  hsvToRgbColor,
  normalizeHexColor,
  rgbToHexColor,
  rgbToHsvColor,
  type HsvColor,
  type RgbColor,
} from '../../lib/colorUtils'
import Input from './Input'

type ColorPickerPanelProps = {
  value: string
  onChange: (value: string) => void
  disabled?: boolean
}


export default function ColorPickerPanel({
  value,
  onChange,
  disabled = false,
}: ColorPickerPanelProps) {
  const saturationValueRef = useRef<HTMLDivElement | null>(null)
  const normalizedHex = normalizeHexColor(value)
  const rgb = useMemo(() => hexToRgbColor(normalizedHex), [normalizedHex])
  const valueHsv = useMemo(() => rgbToHsvColor(rgb), [rgb])
  const [draftHue, setDraftHue] = useState(valueHsv.h)
  const activeHue = valueHsv.s > 0 && valueHsv.v > 0 ? valueHsv.h : draftHue
  const hsv = { ...valueHsv, h: activeHue }

  useEffect(() => {
    if (valueHsv.s > 0 && valueHsv.v > 0) {
      setDraftHue(valueHsv.h)
    }
  }, [valueHsv.h, valueHsv.s, valueHsv.v])

  const commitHsv = (next: Partial<HsvColor>) => {
    if (disabled) return
    const nextHsv = {
      h: next.h ?? hsv.h,
      s: next.s ?? hsv.s,
      v: next.v ?? hsv.v,
    }
    setDraftHue(nextHsv.h)
    onChange(rgbToHexColor(hsvToRgbColor(nextHsv)))
  }

  const commitRgbChannel = (channel: keyof RgbColor, rawValue: string) => {
    if (disabled) return
    const parsed = Number.parseInt(rawValue, 10)
    if (!Number.isFinite(parsed)) return
    onChange(rgbToHexColor({ ...rgb, [channel]: clampNumber(parsed, 0, 255) }))
  }

  const updateSaturationValue = (event: ReactPointerEvent<HTMLDivElement>) => {
    const rect = saturationValueRef.current?.getBoundingClientRect()
    if (!rect) return
    const nextSaturation = clampNumber((event.clientX - rect.left) / rect.width, 0, 1)
    const nextValue = clampNumber(1 - (event.clientY - rect.top) / rect.height, 0, 1)
    commitHsv({ s: nextSaturation, v: nextValue })
  }

  const handleSaturationValuePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (disabled) return
    event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
    updateSaturationValue(event)
  }

  const handleSaturationValuePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (disabled || event.buttons !== 1) return
    updateSaturationValue(event)
  }

  const handleSaturationValueKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (disabled) return
    const step = event.shiftKey ? 0.1 : 0.03
    if (event.key === 'ArrowLeft') {
      event.preventDefault()
      commitHsv({ s: clampNumber(hsv.s - step, 0, 1) })
    } else if (event.key === 'ArrowRight') {
      event.preventDefault()
      commitHsv({ s: clampNumber(hsv.s + step, 0, 1) })
    } else if (event.key === 'ArrowDown') {
      event.preventDefault()
      commitHsv({ v: clampNumber(hsv.v - step, 0, 1) })
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      commitHsv({ v: clampNumber(hsv.v + step, 0, 1) })
    }
  }

  return (
    <div className="space-y-3 text-[hsl(var(--foreground))]">
      <div
        ref={saturationValueRef}
        role="slider"
        tabIndex={disabled ? -1 : 0}
        aria-label="Color saturation and brightness"
        aria-valuetext={`${Math.round(hsv.s * 100)}% saturation, ${Math.round(hsv.v * 100)}% brightness`}
        onPointerDown={handleSaturationValuePointerDown}
        onPointerMove={handleSaturationValuePointerMove}
        onKeyDown={handleSaturationValueKeyDown}
        className="relative h-40 touch-none overflow-hidden rounded-[8px] border border-border/80 shadow-[inset_0_1px_0_hsl(var(--foreground)/0.08)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
        style={{ backgroundColor: `hsl(${hsv.h} 100% 50%)` }}
      >
        <div className="absolute inset-0 bg-[linear-gradient(90deg,#fff,transparent)]" />
        <div className="absolute inset-0 bg-[linear-gradient(0deg,#000,transparent)]" />
        <span
          className="pointer-events-none absolute h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-[0_0_0_1px_hsl(var(--shadow)/0.8),0_2px_8px_hsl(var(--shadow)/0.35)]"
          style={{
            left: `${hsv.s * 100}%`,
            top: `${(1 - hsv.v) * 100}%`,
          }}
        />
      </div>

      <div className="grid grid-cols-[44px_minmax(0,1fr)] items-center gap-3">
        <span
          className="h-9 w-9 rounded-full border border-border/80 shadow-[inset_0_1px_0_hsl(var(--foreground)/0.12),0_4px_12px_hsl(var(--shadow)/0.22)]"
          style={{ backgroundColor: normalizedHex }}
        />
        <div className="relative h-4 rounded-full border border-border/75 bg-[linear-gradient(90deg,#ff0000,#ffff00,#00ff00,#00ffff,#0000ff,#ff00ff,#ff0000)] shadow-[inset_0_1px_0_hsl(var(--foreground)/0.08)]">
          <span
            className="pointer-events-none absolute top-1/2 h-5 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border border-white bg-[hsl(var(--panel-bg))] shadow-[0_0_0_1px_hsl(var(--shadow)/0.7),0_2px_7px_hsl(var(--shadow)/0.32)]"
            style={{
              left: `${(hsv.h / 360) * 100}%`,
              backgroundColor: `hsl(${hsv.h} 100% 50%)`,
            }}
          />
          <input
            type="range"
            min={0}
            max={360}
            step={1}
            value={Math.round(hsv.h)}
            disabled={disabled}
            aria-label="Hue"
            onChange={(event) => commitHsv({ h: Number(event.target.value) })}
            className="absolute inset-0 h-full w-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
          />
        </div>
      </div>

      <div className="grid grid-cols-3 gap-2">
        {(['r', 'g', 'b'] as const).map((channel) => (
          <label key={channel} className="min-w-0 space-y-1">
            <span className="block text-center text-[10px] font-semibold uppercase text-muted-foreground">
              {channel}
            </span>
            <Input
              type="number"
              min={0}
              max={255}
              value={rgb[channel]}
              disabled={disabled}
              onChange={(event) => commitRgbChannel(channel, event.target.value)}
              size="sm"
              className="tv-number-input h-8 px-2 text-center font-mono text-[12px]"
            />
          </label>
        ))}
      </div>

      <div className="rounded-[7px] border border-border/60 bg-[hsl(var(--surface-soft)/0.36)] px-2.5 py-2 text-center font-mono text-[12px] uppercase tracking-[0.04em] text-foreground">
        {normalizedHex}
      </div>
    </div>
  )
}
