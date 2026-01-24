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
import { toTimestamp } from './helpers'
import type { CanvasRenderingTarget2D } from './rendering'
import type { AnySeriesApi } from './seriesTypes'

type TimeGridLinesData = {
  xs: number[]
  color: string
  width: number
}

class TimeGridLinesRenderer implements IPrimitivePaneRenderer {
  private data: TimeGridLinesData | null = null

  update(data: TimeGridLinesData | null) {
    this.data = data
  }

  draw(_target: CanvasRenderingTarget2D, _utils?: DrawingUtils): void {}

  drawBackground(target: CanvasRenderingTarget2D, _utils?: DrawingUtils): void {
    const data = this.data
    if (!data || data.xs.length === 0) return
    target.useMediaCoordinateSpace(({ context, mediaSize }) => {
      const ctx = context
      ctx.save()
      ctx.strokeStyle = data.color
      ctx.lineWidth = data.width
      ctx.beginPath()
      for (const x of data.xs) {
        const alignedX = Math.round(x) + 0.5
        ctx.moveTo(alignedX, 0)
        ctx.lineTo(alignedX, mediaSize.height)
      }
      ctx.stroke()
      ctx.restore()
    })
  }
}

class TimeGridLinesView implements IPrimitivePaneView {
  constructor(private readonly rendererInstance: TimeGridLinesRenderer) {}

  renderer(): IPrimitivePaneRenderer | null {
    return this.rendererInstance
  }
}

export class TimeGridLinesPrimitive implements ISeriesPrimitiveBase<SeriesAttachedParameter<Time>> {
  private chart: IChartApi | null = null
  private requestUpdate?: () => void
  private times: number[]
  private readonly renderer = new TimeGridLinesRenderer()
  private readonly view = new TimeGridLinesView(this.renderer)

  constructor(times: number[]) {
    this.times = times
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

  setTimes(times: number[]): void {
    this.times = times
    this.recalculate()
    if (this.requestUpdate) this.requestUpdate()
  }

  private recalculate(): void {
    if (!this.chart) {
      this.renderer.update(null)
      return
    }
    const timeScale = this.chart.timeScale()
    const xs: number[] = []
    for (const time of this.times) {
      const coord = timeScale.timeToCoordinate(toTimestamp(time))
      if (coord === null) continue
      xs.push(Number(coord))
    }
    this.renderer.update({
      xs,
      color: TV_THEME.grid,
      width: 1,
    })
  }
}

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
