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

export type FillBandRenderPoint = {
  x: number
  upperY: number
  lowerY: number
  color: string
}

export type FillBandRenderSegment = {
  color: string
  points: FillBandRenderPoint[]
}

export const splitFillBandRenderSegments = (
  points: FillBandRenderPoint[]
): FillBandRenderSegment[] => {
  const segments: FillBandRenderSegment[] = []
  let current: FillBandRenderPoint[] = []
  let currentColor: string | null = null

  const flush = () => {
    if (currentColor !== null && current.length >= 2) {
      segments.push({ color: currentColor, points: current })
    }
    current = []
  }

  points.forEach((point) => {
    if (currentColor !== null && point.color !== currentColor) {
      const previous = current[current.length - 1]
      flush()
      current = previous ? [previous] : []
      currentColor = point.color
    } else if (currentColor === null) {
      currentColor = point.color
    }
    current.push(point)
  })

  flush()
  return segments
}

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

      let points: FillBandRenderPoint[] = []

      const drawSegment = (segment: FillBandRenderSegment) => {
        const { color: segmentColor, points: segmentPoints } = segment
        if (segmentPoints.length < 2) {
          return
        }
        const minY = Math.min(...segmentPoints.flatMap((point) => [point.upperY, point.lowerY]))
        const maxY = Math.max(...segmentPoints.flatMap((point) => [point.upperY, point.lowerY]))
        ctx.beginPath()
        ctx.moveTo(segmentPoints[0].x, segmentPoints[0].upperY)
        for (let i = 1; i < segmentPoints.length; i += 1) {
          ctx.lineTo(segmentPoints[i].x, segmentPoints[i].upperY)
        }
        for (let i = segmentPoints.length - 1; i >= 0; i -= 1) {
          ctx.lineTo(segmentPoints[i].x, segmentPoints[i].lowerY)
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
      }

      const flush = () => {
        splitFillBandRenderSegments(points).forEach(drawSegment)
        points = []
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
        points.push({ x: bar.x, upperY, lowerY, color: barColor })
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
