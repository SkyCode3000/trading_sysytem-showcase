import {
  type DrawingUtils,
  type IChartApi,
  type IPrimitivePaneRenderer,
  type IPrimitivePaneView,
  type ISeriesPrimitiveBase,
  type SeriesAttachedParameter,
  type Time,
} from 'lightweight-charts'
import { TV_THEME } from '../../chart/theme'
import type { CanvasRenderingTarget2D } from './rendering'
import type { AnySeriesApi } from './seriesTypes'

type PriceGridLinesData = {
  ys: number[]
  color: string
  width: number
}

class PriceGridLinesRenderer implements IPrimitivePaneRenderer {
  private data: PriceGridLinesData | null = null

  update(data: PriceGridLinesData | null) {
    this.data = data
  }

  draw(_target: CanvasRenderingTarget2D, _utils?: DrawingUtils): void {}

  drawBackground(target: CanvasRenderingTarget2D, _utils?: DrawingUtils): void {
    const data = this.data
    if (!data || data.ys.length === 0) return
    target.useMediaCoordinateSpace(({ context, mediaSize }) => {
      const ctx = context
      ctx.save()
      ctx.strokeStyle = data.color
      ctx.lineWidth = data.width
      ctx.beginPath()
      for (const y of data.ys) {
        const alignedY = Math.round(y) + 0.5
        ctx.moveTo(0, alignedY)
        ctx.lineTo(mediaSize.width, alignedY)
      }
      ctx.stroke()
      ctx.restore()
    })
  }
}

class PriceGridLinesView implements IPrimitivePaneView {
  constructor(private readonly rendererInstance: PriceGridLinesRenderer) {}

  renderer(): IPrimitivePaneRenderer | null {
    return this.rendererInstance
  }
}

export class PriceGridLinesPrimitive implements ISeriesPrimitiveBase<SeriesAttachedParameter<Time>> {
  private chart: IChartApi | null = null
  private series: AnySeriesApi | null = null
  private requestUpdate?: () => void
  private prices: number[]
  private readonly renderer = new PriceGridLinesRenderer()
  private readonly view = new PriceGridLinesView(this.renderer)

  constructor(prices: number[]) {
    this.prices = prices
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

  setPrices(prices: number[]): void {
    this.prices = prices
    this.recalculate()
    if (this.requestUpdate) this.requestUpdate()
  }

  private recalculate(): void {
    if (!this.chart || !this.series) {
      this.renderer.update(null)
      return
    }
    const ys: number[] = []
    for (const price of this.prices) {
      const coord = this.series.priceToCoordinate(price)
      if (coord === null) continue
      ys.push(Number(coord))
    }
    this.renderer.update({
      ys,
      color: TV_THEME.grid,
      width: 1,
    })
  }
}
