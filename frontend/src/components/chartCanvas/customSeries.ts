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
import { withAlpha } from './helpers'
import type { CanvasRenderingTarget2D } from './rendering'

export type FillBandData = { time: UTCTimestamp; upper?: number; lower?: number }
export type FillBandSeriesOptions = CustomSeriesOptions & { fillMode?: 'solid' | 'gradient' }

class FillBandRenderer implements ICustomSeriesPaneRenderer {
  private bars: readonly CustomBarItemData<Time, FillBandData>[] = []
  private color = withAlpha(TV_THEME.textStrong, 0.2)
  private fillMode: 'solid' | 'gradient' = 'solid'
  private transparentColor = withAlpha(TV_THEME.textStrong, 0)

  update(
    bars: readonly CustomBarItemData<Time, FillBandData>[],
    color: string,
    fillMode: 'solid' | 'gradient'
  ) {
    this.bars = bars
    this.color = color
    this.fillMode = fillMode
    this.transparentColor = fillMode === 'gradient' ? withAlpha(color, 0) : color
  }

  draw(target: CanvasRenderingTarget2D, priceConverter: PriceToCoordinateConverter): void {
    if (this.bars.length === 0) return

    target.useMediaCoordinateSpace(({ context }) => {
      const ctx = context
      ctx.save()

      let xs: number[] = []
      let upper: number[] = []
      let lower: number[] = []
      let minY = Infinity
      let maxY = -Infinity

      const flush = () => {
        if (xs.length < 2) {
          xs = []
          upper = []
          lower = []
          minY = Infinity
          maxY = -Infinity
          return
        }
        ctx.beginPath()
        for (let i = 0; i < xs.length; i += 1) {
          ctx.lineTo(xs[i], upper[i])
        }
        for (let i = xs.length - 1; i >= 0; i -= 1) {
          ctx.lineTo(xs[i], lower[i])
        }
        ctx.closePath()
        if (this.fillMode === 'gradient' && Number.isFinite(minY) && Number.isFinite(maxY)) {
          const gradient = ctx.createLinearGradient(0, minY, 0, maxY)
          gradient.addColorStop(0, this.color)
          gradient.addColorStop(1, this.transparentColor)
          ctx.fillStyle = gradient
        } else {
          ctx.fillStyle = this.color
        }
        ctx.fill()
        xs = []
        upper = []
        lower = []
        minY = Infinity
        maxY = -Infinity
      }

      for (const bar of this.bars) {
        const { upper: upperVal, lower: lowerVal } = bar.originalData
        if (upperVal === undefined || lowerVal === undefined) {
          flush()
          continue
        }
        const upperY = priceConverter(upperVal)
        const lowerY = priceConverter(lowerVal)
        if (upperY === null || lowerY === null) {
          flush()
          continue
        }
        xs.push(bar.x)
        upper.push(upperY)
        lower.push(lowerY)
        minY = Math.min(minY, upperY, lowerY)
        maxY = Math.max(maxY, upperY, lowerY)
      }

      flush()
      ctx.restore()
    })
  }
}

export class FillBandView implements ICustomSeriesPaneView<Time, FillBandData, FillBandSeriesOptions> {
  private rendererInstance = new FillBandRenderer()

  renderer(): ICustomSeriesPaneRenderer {
    return this.rendererInstance
  }

  update(
    data: PaneRendererCustomData<Time, FillBandData>,
    seriesOptions: FillBandSeriesOptions
  ) {
    const fillColor = seriesOptions.color ?? withAlpha(TV_THEME.textStrong, 0.2)
    const fillMode = seriesOptions.fillMode ?? 'solid'
    this.rendererInstance.update(data.bars, fillColor, fillMode)
  }

  priceValueBuilder(plotRow: FillBandData): CustomSeriesPricePlotValues {
    if (plotRow.upper === undefined || plotRow.lower === undefined) return []
    return [plotRow.upper, plotRow.lower, plotRow.upper]
  }

  isWhitespace(data: FillBandData): data is FillBandData {
    return data.upper === undefined || data.lower === undefined
  }

  defaultOptions(): FillBandSeriesOptions {
    return { ...customSeriesDefaultOptions, fillMode: 'solid' }
  }
}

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
