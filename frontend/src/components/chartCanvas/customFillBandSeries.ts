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

export type FillBandData = {
  time: UTCTimestamp
  upper?: number
  lower?: number
  color?: string
  topColor?: string
  bottomColor?: string
}
export type FillBandSeriesOptions = CustomSeriesOptions & {
  fillMode?: 'solid' | 'gradient'
  extendToPaneEdges?: boolean
}

export type FillBandRenderPoint = {
  x: number
  upperY: number
  lowerY: number
  color: string
  topColor?: string
  bottomColor?: string
}

export type FillBandRenderSegment = {
  color: string
  points: FillBandRenderPoint[]
}

export const splitFillBandRenderSegments = (
  points: FillBandRenderPoint[],
  maxContiguousXGap?: number | null
): FillBandRenderSegment[] => {
  const segments: FillBandRenderSegment[] = []
  let current: FillBandRenderPoint[] = []
  let currentColorKey: string | null = null
  let previousPoint: FillBandRenderPoint | null = null

  const flush = () => {
    if (currentColorKey !== null && current.length >= 2) {
      segments.push({ color: current[0].color, points: current })
    }
    current = []
  }

  points.forEach((point) => {
    const pointColorKey = `${point.color}:${point.topColor ?? ''}:${point.bottomColor ?? ''}`
    const hasGeometryGap =
      previousPoint !== null &&
      maxContiguousXGap !== null &&
      maxContiguousXGap !== undefined &&
      point.x - previousPoint.x > maxContiguousXGap
    if (currentColorKey !== null && hasGeometryGap) {
      flush()
      currentColorKey = pointColorKey
    } else if (currentColorKey !== null && pointColorKey !== currentColorKey) {
      const previous = current[current.length - 1]
      flush()
      current = previous
        ? [
            {
              ...previous,
              color: point.color,
              topColor: point.topColor,
              bottomColor: point.bottomColor,
            },
          ]
        : []
      currentColorKey = pointColorKey
    } else if (currentColorKey === null) {
      currentColorKey = pointColorKey
    }
    current.push(point)
    previousPoint = point
  })

  flush()
  return segments
}

export const estimateFillBandContiguousXGap = (
  points: FillBandRenderPoint[]
): number | null => {
  let minPositiveGap = Number.POSITIVE_INFINITY
  for (let index = 1; index < points.length; index += 1) {
    const gap = points[index].x - points[index - 1].x
    if (gap > 0 && gap < minPositiveGap) {
      minPositiveGap = gap
    }
  }
  return Number.isFinite(minPositiveGap) ? minPositiveGap * 1.75 : null
}

export const extendFillBandSegmentToPaneEdges = (
  segment: FillBandRenderSegment,
  paneWidth: number
): FillBandRenderSegment => {
  if (segment.points.length === 0 || !Number.isFinite(paneWidth) || paneWidth <= 0) {
    return segment
  }
  const first = segment.points[0]
  const last = segment.points[segment.points.length - 1]
  const points = segment.points.slice()
  if (first.x > 0) {
    points.unshift({ ...first, x: 0 })
  }
  if (last.x < paneWidth) {
    points.push({ ...last, x: paneWidth })
  }
  return { ...segment, points }
}

class FillBandRenderer implements ICustomSeriesPaneRenderer {
  private bars: readonly CustomBarItemData<Time, FillBandData>[] = []
  private visibleRange: IRange<number> | null = null
  private color = withAlpha(TV_THEME.textStrong, 0.2)
  private fillMode: 'solid' | 'gradient' = 'solid'
  private extendToPaneEdges = false

  update(
    bars: readonly CustomBarItemData<Time, FillBandData>[],
    visibleRange: IRange<number> | null,
    color: string,
    fillMode: 'solid' | 'gradient',
    extendToPaneEdges: boolean
  ) {
    this.bars = bars
    this.visibleRange = visibleRange
    this.color = color
    this.fillMode = fillMode
    this.extendToPaneEdges = extendToPaneEdges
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
        const renderSegment = this.extendToPaneEdges
          ? extendFillBandSegmentToPaneEdges(segment, mediaSize.width)
          : segment
        const { color: segmentColor, points: segmentPoints } = renderSegment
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
          gradient.addColorStop(0, segmentPoints[0].topColor ?? segmentColor)
          gradient.addColorStop(1, segmentPoints[0].bottomColor ?? withAlpha(segmentColor, 0))
          ctx.fillStyle = gradient
        } else {
          ctx.fillStyle = segmentColor
        }
        ctx.fill()
      }

      const flush = () => {
        const maxContiguousXGap = estimateFillBandContiguousXGap(points)
        splitFillBandRenderSegments(points, maxContiguousXGap).forEach(drawSegment)
        points = []
      }

      for (let index = from; index < to; index += 1) {
        const bar = this.bars[index]
        const { upper: upperVal, lower: lowerVal, color, topColor, bottomColor } = bar.originalData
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
        points.push({ x: bar.x, upperY, lowerY, color: barColor, topColor, bottomColor })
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
    const extendToPaneEdges = seriesOptions.extendToPaneEdges ?? false
    this.rendererInstance.update(
      data.bars,
      data.visibleRange,
      fillColor,
      fillMode,
      extendToPaneEdges
    )
  }

  priceValueBuilder(plotRow: FillBandData): CustomSeriesPricePlotValues {
    if (plotRow.upper === undefined || plotRow.lower === undefined) return []
    return [plotRow.upper, plotRow.lower, plotRow.upper]
  }

  isWhitespace(data: FillBandData): data is FillBandData {
    return data.upper === undefined || data.lower === undefined
  }

  defaultOptions(): FillBandSeriesOptions {
    return { ...customSeriesDefaultOptions, fillMode: 'solid', extendToPaneEdges: false }
  }
}
