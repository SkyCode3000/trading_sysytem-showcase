import type { Ref } from 'react'
import { STYLE_TAB_PALETTE } from '../../lib/colorPalette'
import type { PlotStyle } from '../../store/appStore'
import Slider from '../ui/Slider'
import { NumericInput } from './SettingsControls'
import {
  LINE_STYLES,
  linePreviewStyle,
} from './styleTabModel'

type StyleColorPopoverProps = {
  colorPopoverRef: Ref<HTMLDivElement>
  customColorInputRef: (node: HTMLInputElement | null) => void
  lineColor: string
  lineOpacity: number
  linePreviewColor: string
  lineStyle: PlotStyle['lineStyle']
  lineThickness: number
  onCustomColorClick: () => void
  onUpdate: (next: Partial<PlotStyle>) => void
}

export default function StyleColorPopover({
  colorPopoverRef,
  customColorInputRef,
  lineColor,
  lineOpacity,
  linePreviewColor,
  lineStyle,
  lineThickness,
  onCustomColorClick,
  onUpdate,
}: StyleColorPopoverProps) {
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
      <div className="mt-3 space-y-3 border-t border-[hsl(var(--border))] pt-3">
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
