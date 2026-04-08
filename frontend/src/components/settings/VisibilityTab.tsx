import { useCallback, useEffect, useRef, useState } from 'react'
import { DEFAULT_VISIBILITY_SETTINGS, useAppStore } from '../../store/appStore'
import { shallow } from 'zustand/shallow'
import { NumericInput, SettingsCheckbox } from './SettingsControls'

interface TimeframeRange {
  enabled: boolean
  min: number
  max: number
}

export default function VisibilityTab() {
  const { visibilitySettings, setVisibilitySetting } = useAppStore(
    (state) => ({
      visibilitySettings: state.visibilitySettings,
      setVisibilitySetting: state.setVisibilitySetting,
    }),
    shallow
  )

  const settings = visibilitySettings || DEFAULT_VISIBILITY_SETTINGS

  const TimeframeRow = ({
    label,
    settingKey,
    maxValue,
  }: {
    label: string
    settingKey: 'seconds' | 'minutes' | 'hours' | 'days' | 'weeks' | 'months'
    maxValue: number
  }) => {
    const range = settings[settingKey] as TimeframeRange
    const isEnabled = range.enabled
    const minPercent = ((range.min - 1) / (maxValue - 1)) * 100
    const maxPercent = ((range.max - 1) / (maxValue - 1)) * 100
    const trackRef = useRef<HTMLDivElement | null>(null)
    const [dragging, setDragging] = useState<'min' | 'max' | null>(null)

    const labelTone = isEnabled
      ? 'text-[hsl(var(--foreground))]'
      : 'text-[hsl(var(--muted-foreground))]'
    const trackTone = isEnabled ? 'bg-[hsl(var(--muted))]' : 'bg-[hsl(var(--border))]'
    const fillTone = isEnabled ? 'bg-[hsl(var(--primary))]' : 'bg-[hsl(var(--muted-foreground))]'
    const handleTone = isEnabled
      ? 'border-[hsl(var(--primary))] bg-[hsl(var(--panel-bg))]'
      : 'border-[hsl(var(--border))] bg-[hsl(var(--muted))]'

    const clampValue = useCallback(
      (value: number) => Math.max(1, Math.min(maxValue, value)),
      [maxValue]
    )
    const valueFromClientX = useCallback(
      (clientX: number) => {
        const rect = trackRef.current?.getBoundingClientRect()
        if (!rect) return range.min
        const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width))
        const raw = Math.round(ratio * (maxValue - 1) + 1)
        return clampValue(raw)
      },
      [clampValue, maxValue, range.min]
    )
    const applyValue = useCallback(
      (nextValue: number, target: 'min' | 'max') => {
        if (target === 'min') {
          const minValue = Math.min(nextValue, range.max)
          setVisibilitySetting(settingKey, { ...range, min: minValue })
        } else {
          const maxValueNext = Math.max(nextValue, range.min)
          setVisibilitySetting(settingKey, { ...range, max: maxValueNext })
        }
      },
      [range, settingKey]
    )

    useEffect(() => {
      if (!dragging) return
      const handleMove = (event: PointerEvent) => {
        const nextValue = valueFromClientX(event.clientX)
        applyValue(nextValue, dragging)
      }
      const handleUp = () => setDragging(null)
      window.addEventListener('pointermove', handleMove)
      window.addEventListener('pointerup', handleUp)
      return () => {
        window.removeEventListener('pointermove', handleMove)
        window.removeEventListener('pointerup', handleUp)
      }
    }, [dragging, range, maxValue, applyValue, valueFromClientX])

    return (
      <div className="flex items-center gap-3 py-2">
        <SettingsCheckbox
          checked={range.enabled}
          onChange={(checked) => setVisibilitySetting(settingKey, { ...range, enabled: checked })}
          className="w-[110px]"
          labelClassName={labelTone}
        >
          {label}
        </SettingsCheckbox>
        <NumericInput
          value={range.min}
          min={1}
          max={range.max}
          fallbackValue={1}
          disabled={!range.enabled}
          align="center"
          showStepper={false}
          size="sm"
          onChange={(value) =>
            setVisibilitySetting(settingKey, { ...range, min: Math.trunc(value) })
          }
          className="w-[88px]"
          inputClassName={labelTone}
        />
        <div
          ref={trackRef}
          className={`relative flex-1 h-2 rounded-full ${trackTone}`}
          onPointerDown={(event) => {
            if (!range.enabled) return
            const nextValue = valueFromClientX(event.clientX)
            const distToMin = Math.abs(nextValue - range.min)
            const distToMax = Math.abs(nextValue - range.max)
            const target = distToMin <= distToMax ? 'min' : 'max'
            applyValue(nextValue, target)
            setDragging(target)
          }}
        >
          <div
            className={`absolute top-1/2 h-[2px] rounded-full ${fillTone}`}
            style={{
              left: `${minPercent}%`,
              right: `${100 - maxPercent}%`,
              transform: 'translateY(-50%)',
            }}
          />
          <div
            className={`absolute top-1/2 h-3 w-3 rounded-full border ${handleTone}`}
            style={{ left: `${minPercent}%`, transform: 'translate(-50%, -50%)' }}
            onPointerDown={(event) => {
              event.stopPropagation()
              if (!range.enabled) return
              setDragging('min')
            }}
          />
          <div
            className={`absolute top-1/2 h-3 w-3 rounded-full border ${handleTone}`}
            style={{ left: `${maxPercent}%`, transform: 'translate(-50%, -50%)' }}
            onPointerDown={(event) => {
              event.stopPropagation()
              if (!range.enabled) return
              setDragging('max')
            }}
          />
        </div>
        <NumericInput
          value={range.max}
          min={range.min}
          max={maxValue}
          fallbackValue={maxValue}
          disabled={!range.enabled}
          align="center"
          showStepper={false}
          size="sm"
          onChange={(value) =>
            setVisibilitySetting(settingKey, { ...range, max: Math.trunc(value) })
          }
          className="w-[88px]"
          inputClassName={labelTone}
        />
      </div>
    )
  }

  return (
    <div className="px-4 py-3 space-y-1">
      {/* Ticks */}
      <SettingsCheckbox
        checked={settings.ticks}
        onChange={(checked) => setVisibilitySetting('ticks', checked)}
        className="py-2"
      >
        Ticks
      </SettingsCheckbox>

      {/* Timeframe ranges */}
      <TimeframeRow label="Seconds" settingKey="seconds" maxValue={59} />
      <TimeframeRow label="Minutes" settingKey="minutes" maxValue={59} />
      <TimeframeRow label="Hours" settingKey="hours" maxValue={24} />
      <TimeframeRow label="Days" settingKey="days" maxValue={366} />
      <TimeframeRow label="Weeks" settingKey="weeks" maxValue={52} />
      <TimeframeRow label="Months" settingKey="months" maxValue={12} />

      {/* Ranges */}
      <SettingsCheckbox
        checked={settings.ranges}
        onChange={(checked) => setVisibilitySetting('ranges', checked)}
        className="py-2"
      >
        Ranges
      </SettingsCheckbox>
    </div>
  )
}
