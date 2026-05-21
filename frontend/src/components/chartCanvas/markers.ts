import {
  type IChartApi,
  type IPrimitivePaneRenderer,
  type IPrimitivePaneView,
  type ISeriesPrimitiveBase,
  type SeriesAttachedParameter,
  type Time,
} from 'lightweight-charts'
import { TV_THEME_FONT } from '../../chart/theme'
import type { CanvasRenderingTarget2D } from './rendering'
import type { AnySeriesApi } from './seriesTypes'
import type { PlotMarkerShape } from './plotSeries'
import type { PlotMarkerVerticalAnchor } from './plotSeriesData'

type RenderPlotMarker = {
  x: number
  y: number | null
  color: string
  shape: PlotMarkerShape
  size: number
  text?: string
  labelText?: string
  textColor?: string
  verticalAnchor: PlotMarkerVerticalAnchor
  verticalOffsetPx: number
}

export type PlotMarkerInput = {
  time: Time
  value: number
  color: string
  shape: PlotMarkerShape
  size: number
  text?: string
  labelText?: string
  textColor?: string
  verticalAnchor?: PlotMarkerVerticalAnchor
  verticalOffsetPx?: number
}

const splitMarkerText = (text?: string): string[] =>
  text
    ? text
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => line.length > 0)
    : []

const measureTextWidth = (ctx: CanvasRenderingContext2D, lines: string[]): number =>
  lines.reduce((maxWidth, line) => Math.max(maxWidth, ctx.measureText(line).width), 0)

const drawCenteredTextLines = (
  ctx: CanvasRenderingContext2D,
  lines: string[],
  x: number,
  y: number,
  color: string,
  fontSize: number
) => {
  if (lines.length === 0) return
  const lineHeight = Math.max(fontSize + 1, Math.round(fontSize * 1.15))
  const firstY = y - ((lines.length - 1) * lineHeight) / 2
  ctx.fillStyle = color
  ctx.font = `600 ${fontSize}px ${TV_THEME_FONT}`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  lines.forEach((line, index) => {
    ctx.fillText(line, x, firstY + index * lineHeight)
  })
}

const isDownMarkerShape = (shape: PlotMarkerShape): boolean =>
  shape === 'triangleDown' || shape === 'arrowDown' || shape === 'labelDown'

const TEXT_TRIANGLE_MARKER_VISUAL_SCALE = 1.8

export const labelMarkerVerticalLayout = (
  shape: 'labelUp' | 'labelDown',
  anchorY: number,
  bodyHeight: number,
  pointer: number
): { tipY: number; bodyTop: number; bodyBottom: number } => {
  const tipY = anchorY
  const bodyTop =
    shape === 'labelUp' ? tipY + pointer : tipY - pointer - bodyHeight
  const bodyBottom = bodyTop + bodyHeight

  return { tipY, bodyTop, bodyBottom }
}

class PlotMarkersRenderer implements IPrimitivePaneRenderer {
  constructor(private readonly getData: () => RenderPlotMarker[] | null) {}

  draw(target: CanvasRenderingTarget2D): void {
    const markers = this.getData()
    if (!markers || markers.length === 0) return

    target.useMediaCoordinateSpace(({ context, mediaSize }) => {
      const ctx = context
      ctx.save()
      ctx.beginPath()
      ctx.rect(0, 0, mediaSize.width, mediaSize.height)
      ctx.clip()
      ctx.lineCap = 'butt'

      for (const marker of markers) {
        const textLines = splitMarkerText(marker.text)
        const labelTextLines = splitMarkerText(marker.labelText)
        const annotationLines = marker.shape === 'char' ? labelTextLines : textLines
        const longestAnnotationText = annotationLines.reduce(
          (max, line) => Math.max(max, line.length),
          0
        )
        const markerMargin =
          marker.shape === 'char'
            ? Math.max(
                16,
                marker.size * Math.max(1, marker.text?.length ?? 1),
                marker.size * 2 + longestAnnotationText * marker.size * 0.5
              )
            : annotationLines.length > 0
              ? Math.max(16, marker.size * 2 + longestAnnotationText * marker.size * 0.5)
            : Math.max(16, marker.size)
        const y =
          marker.verticalAnchor === 'top'
            ? marker.verticalOffsetPx
            : marker.verticalAnchor === 'bottom'
              ? mediaSize.height - marker.verticalOffsetPx
              : marker.y === null
                ? null
                : marker.y + marker.verticalOffsetPx
        if (y === null) continue
        if (
          marker.x < -markerMargin ||
          marker.x > mediaSize.width + markerMargin ||
          y < -markerMargin ||
          y > mediaSize.height + markerMargin
        ) {
          continue
        }
        const size = marker.size
        const half = size / 2
        const triangleScale =
          textLines.length > 0 ? TEXT_TRIANGLE_MARKER_VISUAL_SCALE : 1
        ctx.strokeStyle = marker.color
        ctx.fillStyle = marker.color

        switch (marker.shape) {
          case 'circle':
            ctx.beginPath()
            ctx.arc(marker.x, y, half, 0, Math.PI * 2)
            ctx.fill()
            break
          case 'diamond':
            ctx.beginPath()
            ctx.moveTo(marker.x, y - half)
            ctx.lineTo(marker.x + half, y)
            ctx.lineTo(marker.x, y + half)
            ctx.lineTo(marker.x - half, y)
            ctx.closePath()
            ctx.fill()
            break
          case 'square':
            ctx.fillRect(marker.x - half, y - half, size, size)
            break
          case 'triangleUp':
            ctx.beginPath()
            ctx.moveTo(marker.x, y - half * triangleScale)
            ctx.lineTo(
              marker.x + half * triangleScale,
              y + half * triangleScale
            )
            ctx.lineTo(
              marker.x - half * triangleScale,
              y + half * triangleScale
            )
            ctx.closePath()
            ctx.fill()
            break
          case 'triangleDown':
            ctx.beginPath()
            ctx.moveTo(marker.x, y + half * triangleScale)
            ctx.lineTo(
              marker.x + half * triangleScale,
              y - half * triangleScale
            )
            ctx.lineTo(
              marker.x - half * triangleScale,
              y - half * triangleScale
            )
            ctx.closePath()
            ctx.fill()
            break
          case 'arrowUp':
            ctx.lineWidth = Math.max(1, Math.round(size / 5))
            ctx.lineCap = 'round'
            ctx.lineJoin = 'round'
            ctx.beginPath()
            ctx.moveTo(marker.x, y + half)
            ctx.lineTo(marker.x, y - half)
            ctx.moveTo(marker.x, y - half)
            ctx.lineTo(marker.x - half * 0.65, y - half * 0.25)
            ctx.moveTo(marker.x, y - half)
            ctx.lineTo(marker.x + half * 0.65, y - half * 0.25)
            ctx.stroke()
            ctx.lineCap = 'butt'
            ctx.lineJoin = 'miter'
            break
          case 'arrowDown':
            ctx.lineWidth = Math.max(1, Math.round(size / 5))
            ctx.lineCap = 'round'
            ctx.lineJoin = 'round'
            ctx.beginPath()
            ctx.moveTo(marker.x, y - half)
            ctx.lineTo(marker.x, y + half)
            ctx.moveTo(marker.x, y + half)
            ctx.lineTo(marker.x - half * 0.65, y + half * 0.25)
            ctx.moveTo(marker.x, y + half)
            ctx.lineTo(marker.x + half * 0.65, y + half * 0.25)
            ctx.stroke()
            ctx.lineCap = 'butt'
            ctx.lineJoin = 'miter'
            break
          case 'flag': {
            const poleX = marker.x - half * 0.45
            ctx.lineWidth = Math.max(1, Math.round(size / 6))
            ctx.beginPath()
            ctx.moveTo(poleX, y + half)
            ctx.lineTo(poleX, y - half)
            ctx.stroke()
            ctx.beginPath()
            ctx.moveTo(poleX, y - half)
            ctx.lineTo(marker.x + half, y - half * 0.65)
            ctx.lineTo(poleX, y - half * 0.1)
            ctx.closePath()
            ctx.fill()
            break
          }
          case 'labelUp':
          case 'labelDown': {
            const fontSize = Math.max(9, Math.round(size * 0.72))
            ctx.font = `600 ${fontSize}px ${TV_THEME_FONT}`
            const lineHeight = Math.max(fontSize + 1, Math.round(fontSize * 1.15))
            const textWidth = measureTextWidth(ctx, textLines)
            const width = Math.max(size * 1.3, textWidth + 8)
            const bodyHeight = Math.max(size, textLines.length * lineHeight + 6)
            const pointer = Math.max(3, Math.round(size * 0.3))
            const left = marker.x - width / 2
            const isUp = marker.shape === 'labelUp'
            const { tipY, bodyTop, bodyBottom } = labelMarkerVerticalLayout(
              marker.shape,
              y,
              bodyHeight,
              pointer
            )

            ctx.fillStyle = marker.color
            ctx.fillRect(left, bodyTop, width, bodyHeight)
            ctx.beginPath()
            if (isUp) {
              ctx.moveTo(marker.x, tipY)
              ctx.lineTo(marker.x - pointer, bodyTop)
              ctx.lineTo(marker.x + pointer, bodyTop)
            } else {
              ctx.moveTo(marker.x, tipY)
              ctx.lineTo(marker.x - pointer, bodyBottom)
              ctx.lineTo(marker.x + pointer, bodyBottom)
            }
            ctx.closePath()
            ctx.fill()
            drawCenteredTextLines(
              ctx,
              textLines,
              marker.x,
              bodyTop + bodyHeight / 2,
              marker.textColor ?? '#FFFFFF',
              fontSize
            )
            break
          }
          case 'cross':
            ctx.lineWidth = Math.max(1, Math.round(size / 3))
            ctx.beginPath()
            ctx.moveTo(marker.x - half, y)
            ctx.lineTo(marker.x + half, y)
            ctx.moveTo(marker.x, y - half)
            ctx.lineTo(marker.x, y + half)
            ctx.stroke()
            break
          case 'xCross':
            ctx.lineWidth = Math.max(1, Math.round(size / 3))
            ctx.beginPath()
            ctx.moveTo(marker.x - half, y - half)
            ctx.lineTo(marker.x + half, y + half)
            ctx.moveTo(marker.x + half, y - half)
            ctx.lineTo(marker.x - half, y + half)
            ctx.stroke()
            break
          case 'char':
            if (!marker.text) break
            ctx.font = `600 ${Math.max(10, Math.round(size * 1.15))}px ${TV_THEME_FONT}`
            ctx.fillStyle = marker.color
            ctx.textAlign = 'center'
            ctx.textBaseline = 'middle'
            ctx.fillText(marker.text, marker.x, y)
            break
          default:
            break
        }

        if (
          annotationLines.length > 0 &&
          marker.shape !== 'labelUp' &&
          marker.shape !== 'labelDown'
        ) {
          const fontSize = Math.max(10, Math.round(size * 1.2))
          const direction = isDownMarkerShape(marker.shape) ? -1 : 1
          const markerTextHalf =
            marker.shape === 'triangleUp' || marker.shape === 'triangleDown'
              ? half * triangleScale
              : half
          drawCenteredTextLines(
            ctx,
            annotationLines,
            marker.x,
            y + direction * (markerTextHalf + fontSize * 1.15),
            marker.textColor ?? marker.color,
            fontSize
          )
        }
      }

      ctx.restore()
    })
  }
}

class PlotMarkersView implements IPrimitivePaneView {
  constructor(private readonly rendererInstance: PlotMarkersRenderer) {}

  renderer(): IPrimitivePaneRenderer | null {
    return this.rendererInstance
  }
}

export class PlotMarkersPrimitive implements ISeriesPrimitiveBase<SeriesAttachedParameter<Time>> {
  private chart: IChartApi | null = null
  private series: AnySeriesApi | null = null
  private requestUpdate?: () => void
  private markers: PlotMarkerInput[] = []
  private renderData: RenderPlotMarker[] | null = null
  private readonly renderer = new PlotMarkersRenderer(() => this.renderData)
  private readonly view = new PlotMarkersView(this.renderer)

  constructor(markers: PlotMarkerInput[]) {
    this.markers = markers
  }

  attached(param: SeriesAttachedParameter<Time>): void {
    this.chart = param.chart as IChartApi
    this.series = param.series as AnySeriesApi
    this.requestUpdate = param.requestUpdate
    this.recalculate()
  }

  detached(): void {
    this.chart = null
    this.series = null
    this.requestUpdate = undefined
  }

  updateAllViews(): void {
    this.recalculate()
  }

  paneViews(): readonly IPrimitivePaneView[] {
    return [this.view]
  }

  setMarkers(markers: PlotMarkerInput[]): void {
    this.markers = markers
    this.recalculate()
    if (this.requestUpdate) this.requestUpdate()
  }

  private recalculate(): void {
    if (!this.chart || !this.series) {
      this.renderData = null
      return
    }

    const timeScale = this.chart.timeScale()
    const renderMarkers: RenderPlotMarker[] = []
    for (const marker of this.markers) {
      const x = timeScale.timeToCoordinate(marker.time)
      const verticalAnchor = marker.verticalAnchor ?? 'price'
      const y =
        verticalAnchor === 'top' || verticalAnchor === 'bottom'
          ? null
          : this.series.priceToCoordinate(marker.value)
      if (x === null || (y === null && verticalAnchor === 'price')) continue
      renderMarkers.push({
        x,
        y,
        color: marker.color,
        shape: marker.shape,
        size: marker.size,
        text: marker.text,
        labelText: marker.labelText,
        textColor: marker.textColor,
        verticalAnchor,
        verticalOffsetPx: marker.verticalOffsetPx ?? 0,
      })
    }

    this.renderData = renderMarkers
  }
}
