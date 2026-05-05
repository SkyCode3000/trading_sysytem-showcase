import { useEffect, useRef, useState } from 'react'
import type { Ref } from 'react'
import type { PlotDef } from '../../lib/api'
import { STYLE_TAB_PALETTE } from '../../lib/colorPalette'
import type { PlotStyle } from '../../store/appStore'
import { lineStyleFromPlotStyle, seriesTypeFromPlotType } from '../chartCanvas/plotSeries'
import Slider from '../ui/Slider'
import Switch from '../ui/Switch'
import { NumericInput, SettingsCheckbox } from './SettingsControls'
import { SeriesIcon } from './StyleSeriesIcon'
import {
  LINE_STYLES,
  SERIES_TYPES,
  hexToRgba,
  linePreviewStyle,
  resolvePlotColor,
} from './styleTabModel'

interface StylePlotOutputsSectionProps {
  plots: PlotDef[]
  plotStyles: Record<string, PlotStyle> | null
  setPlotStyle: (plotId: string, style: Partial<PlotStyle>) => void
}

export default function StylePlotOutputsSection({
  plots,
  plotStyles,
  setPlotStyle,
}: StylePlotOutputsSectionProps) {
  const [activeColorId, setActiveColorId] = useState<string | null>(null)
  const [activeSeriesId, setActiveSeriesId] = useState<string | null>(null)
  const colorPopoverRef = useRef<HTMLDivElement | null>(null)
  const seriesPopoverRef = useRef<HTMLDivElement | null>(null)
  const customColorInputRefs = useRef<Record<string, HTMLInputElement | null>>({})

  useEffect(() => {
    const handleMouseDown = (event: MouseEvent) => {
      const target = event.target as HTMLElement
      if (target.closest('[data-popover-trigger]')) return
      if (colorPopoverRef.current?.contains(target)) return
      if (seriesPopoverRef.current?.contains(target)) return
      setActiveColorId(null)
      setActiveSeriesId(null)
    }
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setActiveColorId(null)
        setActiveSeriesId(null)
      }
    }
    document.addEventListener('mousedown', handleMouseDown)
    document.addEventListener('keydown', handleKey)
    return () => {
      document.removeEventListener('mousedown', handleMouseDown)
      document.removeEventListener('keydown', handleKey)
    }
  }, [])

  if (plots.length === 0) {
    return (
      <div className="px-4 py-3 text-[13px] text-[hsl(var(--muted-foreground))]">
        No plot outputs in this script.
      </div>
    )
  }

  return (
    <div className="px-4 py-3 space-y-3">
      {plots.map((plot) => {
        const baseColor = resolvePlotColor(plot.color)
        const baseStyle: PlotStyle = {
          visible: true,
          color: baseColor,
          style: lineStyleFromPlotStyle(plot.style),
          opacity: 100,
          thickness: plot.linewidth || 2,
          lineStyle: lineStyleFromPlotStyle(plot.style),
          seriesType: seriesTypeFromPlotType(plot.plot_type),
          priceLine: Boolean(plot.trackprice),
        }
        const plotStyle = { ...baseStyle, ...(plotStyles?.[plot.id] || {}) }
        const lineColor = plotStyle.color || baseColor
        const lineOpacity = plotStyle.opacity ?? 100
        const lineStyle = plotStyle.lineStyle || 'solid'
        const lineThickness = plotStyle.thickness ?? 2
        const linePreviewColor = hexToRgba(lineColor, lineOpacity)
        const seriesType = plotStyle.seriesType || 'line'
        const updatePlotStyle = (next: Partial<PlotStyle>) =>
          setPlotStyle(plot.id, { ...plotStyle, ...next })

        return (
          <div key={plot.id} className="flex items-center justify-between">
            <SettingsCheckbox
              checked={plotStyle.visible}
              onChange={(checked) => updatePlotStyle({ visible: checked })}
              className="min-w-[120px]"
            >
              {plot.title}
            </SettingsCheckbox>
            <div className="relative flex items-center gap-2">
              <StyleColorTrigger
                active={activeColorId === plot.id}
                linePreviewColor={linePreviewColor}
                lineThickness={lineThickness}
                lineStyle={lineStyle}
                onClick={() => {
                  setActiveColorId((prev) => (prev === plot.id ? null : plot.id))
                  setActiveSeriesId(null)
                }}
              />

              {activeColorId === plot.id ? (
                <StyleColorPopover
                  colorPopoverRef={colorPopoverRef}
                  customColorInputRef={(node) => {
                    customColorInputRefs.current[plot.id] = node
                  }}
                  lineColor={lineColor}
                  lineOpacity={lineOpacity}
                  linePreviewColor={linePreviewColor}
                  lineStyle={lineStyle}
                  lineThickness={lineThickness}
                  onCustomColorClick={() => customColorInputRefs.current[plot.id]?.click()}
                  onUpdate={updatePlotStyle}
                />
              ) : null}

              <button
                type="button"
                data-popover-trigger
                onClick={() => {
                  setActiveSeriesId((prev) => (prev === plot.id ? null : plot.id))
                  setActiveColorId(null)
                }}
                className={`flex h-8 w-8 items-center justify-center rounded-[6px] border bg-[hsl(var(--accent))] text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))] ${
                  activeSeriesId === plot.id
                    ? 'border-[hsl(var(--primary))]'
                    : 'border-[hsl(var(--border))]'
                }`}
                aria-label="Series type"
              >
                <SeriesIcon type={seriesType} />
              </button>

              {activeSeriesId === plot.id ? (
                <StyleSeriesPopover
                  seriesPopoverRef={seriesPopoverRef}
                  plotStyle={plotStyle}
                  seriesType={seriesType}
                  onUpdate={updatePlotStyle}
                />
              ) : null}
            </div>
          </div>
        )
      })}
    </div>
  )
}

function StyleColorTrigger({
  active,
  linePreviewColor,
  lineThickness,
  lineStyle,
  onClick,
}: {
  active: boolean
  linePreviewColor: string
  lineThickness: number
  lineStyle: string
  onClick: () => void
}) {
  return (
    <button
      type="button"
      data-popover-trigger
      onClick={onClick}
      className={`flex h-8 w-[94px] items-center gap-2 rounded-[6px] border bg-[hsl(var(--accent))] px-2 text-left ${
        active ? 'border-[hsl(var(--primary))]' : 'border-[hsl(var(--border))]'
      }`}
    >
      <span
        className="h-5 w-5 rounded-[4px] border border-[hsl(var(--border))] bg-[linear-gradient(45deg,hsl(var(--foreground)/0.16)_25%,transparent_25%,transparent_50%,hsl(var(--foreground)/0.16)_50%,hsl(var(--foreground)/0.16)_75%,transparent_75%,transparent_100%)] bg-[length:6px_6px]"
        style={{ backgroundColor: linePreviewColor }}
      />
      <span
        className="flex-1 rounded-full"
        style={{
          height: Math.max(1, Math.min(4, lineThickness)),
          ...linePreviewStyle(linePreviewColor, lineStyle),
        }}
      />
    </button>
  )
}

function StyleColorPopover({
  colorPopoverRef,
  customColorInputRef,
  lineColor,
  lineOpacity,
  linePreviewColor,
  lineStyle,
  lineThickness,
  onCustomColorClick,
  onUpdate,
}: {
  colorPopoverRef: Ref<HTMLDivElement>
  customColorInputRef: (node: HTMLInputElement | null) => void
  lineColor: string
  lineOpacity: number
  linePreviewColor: string
  lineStyle: PlotStyle['lineStyle']
  lineThickness: number
  onCustomColorClick: () => void
  onUpdate: (next: Partial<PlotStyle>) => void
}) {
  return (
    <div
      ref={colorPopoverRef}
      className="absolute right-10 top-10 z-30 w-[260px] rounded-[8px] border border-[hsl(var(--border))] bg-[hsl(var(--panel-bg))] p-3 shadow-[0_10px_24px_hsl(var(--shadow)/0.35)]"
    >
      <button
        type="button"
        onClick={onCustomColorClick}
        className="flex h-6 w-6 items-center justify-center rounded-[6px] border border-[hsl(var(--border))] text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))]"
        aria-label="Add custom color"
      >
        +
      </button>
      <input
        ref={customColorInputRef}
        type="color"
        value={lineColor}
        onChange={(event) => onUpdate({ color: event.target.value })}
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
      />
      <div className="mt-3 grid grid-cols-12 gap-1">
        {STYLE_TAB_PALETTE.map((color) => {
          const isActive = color.toLowerCase() === lineColor.toLowerCase()
          return (
            <button
              key={color}
              type="button"
              onClick={() => onUpdate({ color })}
              className={`h-4 w-4 rounded-[3px] border ${
                isActive ? 'border-[hsl(var(--primary))]' : 'border-[hsl(var(--border))]'
              }`}
              style={{ backgroundColor: color }}
              aria-label={`Select ${color}`}
            />
          )
        })}
      </div>
      <div className="mt-3 border-t border-[hsl(var(--border))] pt-3 space-y-3">
        <StyleOpacityControl
          lineColor={lineColor}
          lineOpacity={lineOpacity}
          onUpdate={onUpdate}
        />
        <StyleThicknessControl
          linePreviewColor={linePreviewColor}
          lineThickness={lineThickness}
          onUpdate={onUpdate}
        />
        <StyleLineStyleControl
          linePreviewColor={linePreviewColor}
          lineStyle={lineStyle}
          onUpdate={onUpdate}
        />
      </div>
    </div>
  )
}

function StyleOpacityControl({
  lineColor,
  lineOpacity,
  onUpdate,
}: {
  lineColor: string
  lineOpacity: number
  onUpdate: (next: Partial<PlotStyle>) => void
}) {
  return (
    <div className="space-y-2">
      <div className="text-[12px] text-[hsl(var(--muted-foreground))]">Opacity</div>
      <div className="flex items-center gap-2">
        <Slider
          value={lineOpacity}
          min={0}
          max={100}
          onChange={(value) => onUpdate({ opacity: Math.trunc(value) })}
          className="flex-1"
          trackClassName="bg-[hsl(var(--muted))]"
          fillStyle={{ backgroundColor: lineColor }}
          thumbStyle={{ borderColor: lineColor }}
          ariaLabel="Opacity"
        />
        <div className="flex items-center gap-1.5">
          <NumericInput
            value={lineOpacity}
            min={0}
            max={100}
            fallbackValue={100}
            stepperVisibility="always"
            size="sm"
            align="right"
            onChange={(value) =>
              onUpdate({
                opacity: Math.max(0, Math.min(100, Math.trunc(value))),
              })
            }
            className="w-[72px]"
          />
          <span className="text-[12px] text-[hsl(var(--muted-foreground))]">%</span>
        </div>
      </div>
    </div>
  )
}

function StyleThicknessControl({
  linePreviewColor,
  lineThickness,
  onUpdate,
}: {
  linePreviewColor: string
  lineThickness: number
  onUpdate: (next: Partial<PlotStyle>) => void
}) {
  return (
    <div className="space-y-2">
      <div className="text-[12px] text-[hsl(var(--muted-foreground))]">Thickness</div>
      <div className="grid grid-cols-4 gap-2">
        {[1, 2, 3, 4].map((value) => (
          <button
            key={value}
            type="button"
            onClick={() => onUpdate({ thickness: value })}
            className={`flex h-8 items-center justify-center rounded-[6px] border ${
              lineThickness === value
                ? 'border-[hsl(var(--primary))] bg-[hsl(var(--muted))]'
                : 'border-[hsl(var(--border))] bg-[hsl(var(--accent))]'
            }`}
          >
            <span
              className="w-6 rounded-full"
              style={{
                height: value,
                backgroundColor: linePreviewColor,
              }}
            />
          </button>
        ))}
      </div>
    </div>
  )
}

function StyleLineStyleControl({
  linePreviewColor,
  lineStyle,
  onUpdate,
}: {
  linePreviewColor: string
  lineStyle: PlotStyle['lineStyle']
  onUpdate: (next: Partial<PlotStyle>) => void
}) {
  return (
    <div className="space-y-2">
      <div className="text-[12px] text-[hsl(var(--muted-foreground))]">Line style</div>
      <div className="grid grid-cols-3 gap-2">
        {LINE_STYLES.map((styleOption) => (
          <button
            key={styleOption.id}
            type="button"
            onClick={() =>
              onUpdate({
                lineStyle: styleOption.id,
                style: styleOption.id,
              })
            }
            className={`flex h-8 items-center justify-center rounded-[6px] border ${
              lineStyle === styleOption.id
                ? 'border-[hsl(var(--primary))] bg-[hsl(var(--muted))]'
                : 'border-[hsl(var(--border))] bg-[hsl(var(--accent))]'
            }`}
          >
            <span
              className="h-[2px] w-6 rounded-full"
              style={linePreviewStyle(linePreviewColor, styleOption.id)}
            />
          </button>
        ))}
      </div>
    </div>
  )
}

function StyleSeriesPopover({
  seriesPopoverRef,
  plotStyle,
  seriesType,
  onUpdate,
}: {
  seriesPopoverRef: Ref<HTMLDivElement>
  plotStyle: PlotStyle
  seriesType: PlotStyle['seriesType']
  onUpdate: (next: Partial<PlotStyle>) => void
}) {
  return (
    <div
      ref={seriesPopoverRef}
      className="absolute right-0 top-10 z-30 w-[220px] rounded-[8px] border border-[hsl(var(--border))] bg-[hsl(var(--panel-bg))] p-2 shadow-[0_10px_24px_hsl(var(--shadow)/0.35)]"
    >
      <div className="flex items-center justify-between px-2 py-2 text-[12px] text-[hsl(var(--muted-foreground))]">
        <span>Price line</span>
        <Switch
          checked={Boolean(plotStyle.priceLine)}
          onChange={(checked) => onUpdate({ priceLine: checked })}
        />
      </div>
      <div className="h-px bg-[hsl(var(--border))] my-1" />
      <div className="max-h-[260px] overflow-y-auto">
        {SERIES_TYPES.map((type) => (
          <button
            key={type.id}
            type="button"
            onClick={() => onUpdate({ seriesType: type.id })}
            className={`flex w-full items-center gap-2 rounded-[6px] px-2 py-1.5 text-left text-[13px] ${
              seriesType === type.id
                ? 'bg-[hsl(var(--muted))] text-[hsl(var(--foreground))]'
                : 'text-[hsl(var(--muted-foreground))] hover:bg-[hsl(var(--muted))]'
            }`}
          >
            <SeriesIcon type={type.id} />
            <span>{type.label}</span>
          </button>
        ))}
      </div>
    </div>
  )
}
