import {
  customSeriesDefaultOptions,
  type CustomBarItemData,
  type CustomSeriesOptions,
  type CustomSeriesPricePlotValues,
  type ICustomSeriesPaneRenderer,
  type ICustomSeriesPaneView,
  type IRange,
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
  private visibleRange: IRange<number> | null = null
  private baseValue = 0
  private barWidth = 4
  private defaultColor = TV_THEME.textStrong

  update(
    bars: readonly CustomBarItemData<Time, HistogramBarData>[],
    visibleRange: IRange<number> | null,
    baseValue: number,
    barWidth: number,
    defaultColor: string
  ) {
    this.bars = bars
    this.visibleRange = visibleRange
    this.baseValue = baseValue
    this.barWidth = barWidth
    this.defaultColor = defaultColor
  }

  draw(target: CanvasRenderingTarget2D, priceConverter: PriceToCoordinateConverter): void {
    const visibleRange = this.visibleRange
    if (this.bars.length === 0 || !visibleRange) return

    target.useMediaCoordinateSpace(({ context, mediaSize }) => {
      const ctx = context
      const baseY = priceConverter(this.baseValue)
      if (baseY === null) return
      if (!Number.isFinite(baseY)) return
      const from = Math.max(0, Math.floor(visibleRange.from))
      const to = Math.min(this.bars.length, Math.ceil(visibleRange.to))
      if (from >= to) return

      const width = Math.max(1, Math.round(this.barWidth))
      const half = width / 2

      ctx.save()
      ctx.beginPath()
      ctx.rect(0, 0, mediaSize.width, mediaSize.height)
      ctx.clip()
      for (let index = from; index < to; index += 1) {
        const bar = this.bars[index]
        const value = bar.originalData.value
        if (value === undefined || !Number.isFinite(bar.x)) continue
        const y = priceConverter(value)
        if (y === null || !Number.isFinite(y)) continue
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
    this.rendererInstance.update(data.bars, data.visibleRange, baseValue, barWidth, defaultColor)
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
