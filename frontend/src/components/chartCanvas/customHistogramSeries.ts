import {
  customSeriesDefaultOptions,
  type CustomBarItemData,
  type CustomSeriesOptions,
  type CustomSeriesPricePlotValues,
  type ICustomSeriesPaneRenderer,
  type ICustomSeriesPaneView,
  type PaneRendererCustomData,
  type PriceToCoordinateConverter,
  type Time,
  type UTCTimestamp,
} from 'lightweight-charts'
import { TV_THEME } from '../../chart/theme'
import type { CanvasRenderingTarget2D } from './rendering'

export type HistogramBarData = { time: UTCTimestamp; value?: number; color?: string }

export type HistogramSeriesOptions = CustomSeriesOptions & {
  baseValue: number
  barWidth: number
}

class HistogramBarsRenderer implements ICustomSeriesPaneRenderer {
  private bars: readonly CustomBarItemData<Time, HistogramBarData>[] = []
  private baseValue = 0
  private barWidth = 4
  private defaultColor = TV_THEME.textStrong

  update(
    bars: readonly CustomBarItemData<Time, HistogramBarData>[],
    baseValue: number,
    barWidth: number,
    defaultColor: string
  ) {
    this.bars = bars
    this.baseValue = baseValue
    this.barWidth = barWidth
    this.defaultColor = defaultColor
  }

  draw(target: CanvasRenderingTarget2D, priceConverter: PriceToCoordinateConverter): void {
    if (this.bars.length === 0) return

    target.useMediaCoordinateSpace(({ context }) => {
      const ctx = context
      const baseY = priceConverter(this.baseValue)
      if (baseY === null) return
      const width = Math.max(1, Math.round(this.barWidth))
      const half = width / 2

      ctx.save()
      for (const bar of this.bars) {
        const value = bar.originalData.value
        if (value === undefined) continue
        const y = priceConverter(value)
        if (y === null) continue
        const top = Math.min(y, baseY)
        const height = Math.max(1, Math.abs(baseY - y))
        ctx.fillStyle = bar.originalData.color ?? bar.barColor ?? this.defaultColor
        ctx.fillRect(Math.round(bar.x - half), Math.round(top), width, Math.round(height))
      }
      ctx.restore()
    })
  }
}

export class HistogramBarsView
  implements ICustomSeriesPaneView<Time, HistogramBarData, HistogramSeriesOptions>
{
  private rendererInstance = new HistogramBarsRenderer()
  private baseValue = 0

  renderer(): ICustomSeriesPaneRenderer {
    return this.rendererInstance
  }

  update(
    data: PaneRendererCustomData<Time, HistogramBarData>,
    seriesOptions: HistogramSeriesOptions
  ) {
    const baseValue = Number.isFinite(seriesOptions.baseValue) ? seriesOptions.baseValue : 0
    const barWidth = Number.isFinite(seriesOptions.barWidth) ? seriesOptions.barWidth : 4
    const defaultColor = seriesOptions.color ?? TV_THEME.textStrong
    this.baseValue = baseValue
    this.rendererInstance.update(data.bars, baseValue, barWidth, defaultColor)
  }

  priceValueBuilder(plotRow: HistogramBarData): CustomSeriesPricePlotValues {
    if (plotRow.value === undefined) return []
    return [plotRow.value, this.baseValue]
  }

  isWhitespace(data: HistogramBarData): data is HistogramBarData {
    return data.value === undefined
  }

  defaultOptions(): HistogramSeriesOptions {
    return {
      ...customSeriesDefaultOptions,
      baseValue: 0,
      barWidth: 4,
      color: TV_THEME.textStrong,
    }
  }
}
