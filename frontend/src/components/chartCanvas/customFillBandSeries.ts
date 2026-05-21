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
import { withAlpha } from './helpers'
import type { CanvasRenderingTarget2D } from './rendering'

export type FillBandData = { time: UTCTimestamp; upper?: number; lower?: number; color?: string }
export type FillBandSeriesOptions = CustomSeriesOptions & { fillMode?: 'solid' | 'gradient' }

class FillBandRenderer implements ICustomSeriesPaneRenderer {
  private bars: readonly CustomBarItemData<Time, FillBandData>[] = []
  private visibleRange: IRange<number> | null = null
  private color = withAlpha(TV_THEME.textStrong, 0.2)
  private fillMode: 'solid' | 'gradient' = 'solid'
  private transparentColor = withAlpha(TV_THEME.textStrong, 0)

  update(
    bars: readonly CustomBarItemData<Time, FillBandData>[],
    visibleRange: IRange<number> | null,
    color: string,
    fillMode: 'solid' | 'gradient'
  ) {
    this.bars = bars
    this.visibleRange = visibleRange
    this.color = color
    this.fillMode = fillMode
    this.transparentColor = fillMode === 'gradient' ? withAlpha(color, 0) : color
  }

  draw(target: CanvasRenderingTarget2D, priceConverter: PriceToCoordinateConverter): void {
    const visibleRange = this.visibleRange
    if (this.bars.length === 0 || !visibleRange) return

    target.useMediaCoordinateSpace(({ context, mediaSize }) => {
      const ctx = context
      const from = Math.max(0, Math.floor(visibleRange.from))
      const to = Math.min(this.bars.length, Math.ceil(visibleRange.to))
      if (from >= to) return

      ctx.save()
      ctx.beginPath()
      ctx.rect(0, 0, mediaSize.width, mediaSize.height)
      ctx.clip()

      let xs: number[] = []
      let upper: number[] = []
      let lower: number[] = []
      let minY = Infinity
      let maxY = -Infinity

      let segmentColor = this.color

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
        ctx.moveTo(xs[0], upper[0])
        for (let i = 1; i < xs.length; i += 1) {
          ctx.lineTo(xs[i], upper[i])
        }
        for (let i = xs.length - 1; i >= 0; i -= 1) {
          ctx.lineTo(xs[i], lower[i])
        }
        ctx.closePath()
        if (this.fillMode === 'gradient' && Number.isFinite(minY) && Number.isFinite(maxY)) {
          const gradient = ctx.createLinearGradient(0, minY, 0, maxY)
          gradient.addColorStop(0, segmentColor)
          gradient.addColorStop(1, this.transparentColor)
          ctx.fillStyle = gradient
        } else {
          ctx.fillStyle = segmentColor
        }
        ctx.fill()
        xs = []
        upper = []
        lower = []
        minY = Infinity
        maxY = -Infinity
      }

      for (let index = from; index < to; index += 1) {
        const bar = this.bars[index]
        const { upper: upperVal, lower: lowerVal, color } = bar.originalData
        if (
          upperVal === undefined ||
          lowerVal === undefined ||
          !Number.isFinite(bar.x)
        ) {
          flush()
          continue
        }
        const barColor = color ?? this.color
        if (xs.length > 0 && barColor !== segmentColor) {
          flush()
        }
        segmentColor = barColor
        const upperY = priceConverter(upperVal)
        const lowerY = priceConverter(lowerVal)
        if (
          upperY === null ||
          lowerY === null ||
          !Number.isFinite(upperY) ||
          !Number.isFinite(lowerY)
        ) {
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
    this.rendererInstance.update(data.bars, data.visibleRange, fillColor, fillMode)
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
