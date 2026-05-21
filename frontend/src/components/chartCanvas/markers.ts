import {
  type IChartApi,
  type IPrimitivePaneRenderer,
  type IPrimitivePaneView,
  type ISeriesPrimitiveBase,
  type SeriesAttachedParameter,
  type Time,
} from 'lightweight-charts'
import type { CanvasRenderingTarget2D } from './rendering'
import type { AnySeriesApi } from './seriesTypes'
import type { PlotMarkerShape } from './plotSeries'

type RenderPlotMarker = {
  x: number
  y: number
  color: string
  shape: PlotMarkerShape
  size: number
}

export type PlotMarkerInput = {
  time: Time
  value: number
  color: string
  shape: PlotMarkerShape
  size: number
}

class PlotMarkersRenderer implements IPrimitivePaneRenderer {
  constructor(private readonly getData: () => RenderPlotMarker[] | null) {}

  draw(target: CanvasRenderingTarget2D): void {
    const markers = this.getData()
    if (!markers || markers.length === 0) return

    target.useMediaCoordinateSpace(({ context, mediaSize }) => {
      const ctx = context
      let margin = 16
      for (const marker of markers) {
        margin = Math.max(margin, marker.size)
      }
      ctx.save()
      ctx.beginPath()
      ctx.rect(0, 0, mediaSize.width, mediaSize.height)
      ctx.clip()
      ctx.lineCap = 'butt'

      for (const marker of markers) {
        if (
          marker.x < -margin ||
          marker.x > mediaSize.width + margin ||
          marker.y < -margin ||
          marker.y > mediaSize.height + margin
        ) {
          continue
        }
        const size = marker.size
        const half = size / 2
        ctx.strokeStyle = marker.color
        ctx.fillStyle = marker.color

        switch (marker.shape) {
          case 'circle':
            ctx.beginPath()
            ctx.arc(marker.x, marker.y, half, 0, Math.PI * 2)
            ctx.fill()
            break
          case 'diamond':
            ctx.beginPath()
            ctx.moveTo(marker.x, marker.y - half)
            ctx.lineTo(marker.x + half, marker.y)
            ctx.lineTo(marker.x, marker.y + half)
            ctx.lineTo(marker.x - half, marker.y)
            ctx.closePath()
            ctx.fill()
            break
          case 'square':
            ctx.fillRect(marker.x - half, marker.y - half, size, size)
            break
          case 'triangleUp':
            ctx.beginPath()
            ctx.moveTo(marker.x, marker.y - half)
            ctx.lineTo(marker.x + half, marker.y + half)
            ctx.lineTo(marker.x - half, marker.y + half)
            ctx.closePath()
            ctx.fill()
            break
          case 'triangleDown':
            ctx.beginPath()
            ctx.moveTo(marker.x, marker.y + half)
            ctx.lineTo(marker.x + half, marker.y - half)
            ctx.lineTo(marker.x - half, marker.y - half)
            ctx.closePath()
            ctx.fill()
            break
          case 'cross':
            ctx.lineWidth = Math.max(1, Math.round(size / 3))
            ctx.beginPath()
            ctx.moveTo(marker.x - half, marker.y)
            ctx.lineTo(marker.x + half, marker.y)
            ctx.moveTo(marker.x, marker.y - half)
            ctx.lineTo(marker.x, marker.y + half)
            ctx.stroke()
            break
          default:
            break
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
      const y = this.series.priceToCoordinate(marker.value)
      if (x === null || y === null) continue
      renderMarkers.push({
        x,
        y,
        color: marker.color,
        shape: marker.shape,
        size: marker.size,
      })
    }

    this.renderData = renderMarkers
  }
}
