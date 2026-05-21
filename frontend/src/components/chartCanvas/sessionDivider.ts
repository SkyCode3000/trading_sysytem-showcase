import {
  type DrawingUtils,
  type IChartApi,
  type IPrimitivePaneRenderer,
  type IPrimitivePaneView,
  type ISeriesPrimitiveBase,
  type SeriesAttachedParameter,
  type Time,
} from 'lightweight-charts'
import type { CanvasRenderingTarget2D } from './rendering'
import { toTimestamp } from './helpers'

type SessionDividerData = {
  x: number
  color: string
  width: number
}

class SessionDividerRenderer implements IPrimitivePaneRenderer {
  private data: SessionDividerData | null = null

  update(data: SessionDividerData | null) {
    this.data = data
  }

  draw(target: CanvasRenderingTarget2D, _utils?: DrawingUtils): void {
    const data = this.data
    if (!data) return
    target.useMediaCoordinateSpace(({ context, mediaSize }) => {
      const ctx = context
      const alignedX = Math.round(data.x) + 0.5
      ctx.save()
      ctx.strokeStyle = data.color
      ctx.lineWidth = data.width
      ctx.setLineDash([6, 5])
      ctx.beginPath()
      ctx.moveTo(alignedX, 0)
      ctx.lineTo(alignedX, mediaSize.height)
      ctx.stroke()
      ctx.setLineDash([])
      ctx.fillStyle = data.color
      ctx.font = '600 10px system-ui, -apple-system, BlinkMacSystemFont, sans-serif'
      ctx.textBaseline = 'top'
      ctx.fillText('BOT', alignedX + 8, 8)
      ctx.restore()
    })
  }

  drawBackground(_target: CanvasRenderingTarget2D, _utils?: DrawingUtils): void {}
}

class SessionDividerView implements IPrimitivePaneView {
  constructor(private readonly rendererInstance: SessionDividerRenderer) {}

  renderer(): IPrimitivePaneRenderer | null {
    return this.rendererInstance
  }
}

export class SessionDividerPrimitive implements ISeriesPrimitiveBase<SeriesAttachedParameter<Time>> {
  private chart: IChartApi | null = null
  private requestUpdate?: () => void
  private time: number | null
  private readonly color: string
  private readonly renderer = new SessionDividerRenderer()
  private readonly view = new SessionDividerView(this.renderer)

  constructor(time: number | null, color = '#F6C945') {
    this.time = time
    this.color = color
  }

  attached(param: SeriesAttachedParameter<Time>): void {
    this.chart = param.chart as IChartApi
    this.requestUpdate = param.requestUpdate
    this.recalculate()
  }

  detached(): void {
    this.chart = null
    this.requestUpdate = undefined
  }

  updateAllViews(): void {
    this.recalculate()
  }

  paneViews(): readonly IPrimitivePaneView[] {
    return [this.view]
  }

  setTime(time: number | null): void {
    this.time = time
    this.recalculate()
    if (this.requestUpdate) this.requestUpdate()
  }

  private recalculate(): void {
    if (!this.chart || !this.time) {
      this.renderer.update(null)
      return
    }
    const coord = this.chart.timeScale().timeToCoordinate(toTimestamp(this.time))
    if (coord === null) {
      this.renderer.update(null)
      return
    }
    this.renderer.update({
      x: Number(coord),
      color: this.color,
      width: 2,
    })
  }
}
