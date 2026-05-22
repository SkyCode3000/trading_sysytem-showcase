import type { Ref } from 'react'
import type { PlotDef } from '../../lib/api'
import { useI18n } from '../../i18n'
import type { PlotStyle } from '../../store/appStore'
import { lineStyleFromPlotStyle, seriesTypeFromPlotType } from '../chartCanvas/plotSeries'
import { SettingsCheckbox } from './SettingsControls'
import StylePlotColorControl from './StylePlotColorControl'
import StyleSeriesPopover from './StyleSeriesPopover'
import { SeriesIcon } from './StyleSeriesIcon'
import {
  hexToRgba,
  resolvePlotColor,
} from './styleTabModel'

type StylePlotOutputRowProps = {
  activeColor: boolean
  activeSeries: boolean
  colorPopoverRef: Ref<HTMLDivElement>
  customColorInputRef: (node: HTMLInputElement | null) => void
  onCustomColorClick: () => void
  onToggleColor: () => void
  onToggleSeries: () => void
  plot: PlotDef
  plotStyleOverride?: PlotStyle
  seriesPopoverRef: Ref<HTMLDivElement>
  setPlotStyle: (plotId: string, style: Partial<PlotStyle>) => void
}

export default function StylePlotOutputRow({
  activeColor,
  activeSeries,
  colorPopoverRef,
  customColorInputRef,
  onCustomColorClick,
  onToggleColor,
  onToggleSeries,
  plot,
  plotStyleOverride,
  seriesPopoverRef,
  setPlotStyle,
}: StylePlotOutputRowProps) {
  const { t } = useI18n()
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
  const plotStyle = { ...baseStyle, ...(plotStyleOverride || {}) }
  const lineColor = plotStyle.color || baseColor
  const lineOpacity = plotStyle.opacity ?? 100
  const lineStyle = plotStyle.lineStyle || 'solid'
  const lineThickness = plotStyle.thickness ?? 2
  const linePreviewColor = hexToRgba(lineColor, lineOpacity)
  const seriesType = plotStyle.seriesType || 'line'
  const updatePlotStyle = (next: Partial<PlotStyle>) =>
    setPlotStyle(plot.id, { ...plotStyle, ...next })

  return (
    <div className="flex items-center justify-between">
      <SettingsCheckbox
        checked={plotStyle.visible}
        onChange={(checked) => updatePlotStyle({ visible: checked })}
        className="min-w-[120px]"
      >
        {plot.title}
      </SettingsCheckbox>
      <div className="relative flex items-center gap-2">
        <StylePlotColorControl
          active={activeColor}
          colorPopoverRef={colorPopoverRef}
          customColorInputRef={customColorInputRef}
          lineColor={lineColor}
          lineOpacity={lineOpacity}
          linePreviewColor={linePreviewColor}
          lineStyle={lineStyle}
          lineThickness={lineThickness}
          onCustomColorClick={onCustomColorClick}
          onToggle={onToggleColor}
          onUpdate={updatePlotStyle}
        />

        <button
          type="button"
          data-popover-trigger
          onClick={onToggleSeries}
          className={`flex h-8 w-8 items-center justify-center rounded-[6px] border bg-[hsl(var(--accent))] text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--foreground))] ${
            activeSeries
              ? 'border-[hsl(var(--primary))]'
              : 'border-[hsl(var(--border))]'
          }`}
          aria-label={t('settings.style.seriesType')}
        >
          <SeriesIcon type={seriesType} />
        </button>

        {activeSeries ? (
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
}
