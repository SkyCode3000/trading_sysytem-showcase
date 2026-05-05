import type { Ref } from 'react'
import type { PlotStyle } from '../../store/appStore'
import { linePreviewStyle } from './styleTabModel'
import StyleColorPopover from './StyleColorPopover'

type StylePlotColorControlProps = {
  active: boolean
  colorPopoverRef: Ref<HTMLDivElement>
  customColorInputRef: (node: HTMLInputElement | null) => void
  lineColor: string
  lineOpacity: number
  linePreviewColor: string
  lineStyle: PlotStyle['lineStyle']
  lineThickness: number
  onCustomColorClick: () => void
  onToggle: () => void
  onUpdate: (next: Partial<PlotStyle>) => void
}

export default function StylePlotColorControl({
  active,
  colorPopoverRef,
  customColorInputRef,
  lineColor,
  lineOpacity,
  linePreviewColor,
  lineStyle,
  lineThickness,
  onCustomColorClick,
  onToggle,
  onUpdate,
}: StylePlotColorControlProps) {
  return (
    <>
      <StyleColorTrigger
        active={active}
        linePreviewColor={linePreviewColor}
        lineThickness={lineThickness}
        lineStyle={lineStyle}
        onClick={onToggle}
      />

      {active ? (
        <StyleColorPopover
          colorPopoverRef={colorPopoverRef}
          customColorInputRef={customColorInputRef}
          lineColor={lineColor}
          lineOpacity={lineOpacity}
          linePreviewColor={linePreviewColor}
          lineStyle={lineStyle}
          lineThickness={lineThickness}
          onCustomColorClick={onCustomColorClick}
          onUpdate={onUpdate}
        />
      ) : null}
    </>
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
