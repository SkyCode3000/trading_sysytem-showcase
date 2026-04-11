import {
  type IChartApi,
  type IPrimitivePaneRenderer,
  type IPrimitivePaneView,
  type ISeriesPrimitiveBase,
  type SeriesAttachedParameter,
  type Time,
} from 'lightweight-charts'
import type { AnySeriesApi } from './seriesTypes'
import { recordChartPerf } from './perf'
import { samePaneInputRefs } from './objectsInput'
import { PaneObjectsCache } from './objectsCache'
import { PaneObjectsRenderer } from './objectsRenderer'
import { buildPaneObjectsRenderData } from './objectsRenderData'
import type { PaneObjectsInput, RenderData } from './objectsTypes'
import {
  measureObjectTextWithCache,
  type ObjectTextMeasureContext,
} from './objectsTextMeasure'

export type { PaneObjectsInput } from './objectsTypes'
export { computeTableLayout } from './objectTableLayout'
export { collectPanePriceRange, hasPaneObjects } from './objectsInput'

class PaneObjectsView implements IPrimitivePaneView {
  constructor(private readonly rendererInstance: PaneObjectsRenderer) {}

  renderer(): IPrimitivePaneRenderer | null {
    return this.rendererInstance
  }
}

export class PaneObjectsPrimitive implements ISeriesPrimitiveBase<SeriesAttachedParameter<Time>> {
  private chart: IChartApi | null = null
  private series: AnySeriesApi | null = null
  private requestUpdate?: () => void
  private renderData: RenderData | null = null
  private textMeasureContext: ObjectTextMeasureContext = null
  private readonly cache = new PaneObjectsCache()
  private readonly renderer = new PaneObjectsRenderer(() => this.renderData)
  private readonly view = new PaneObjectsView(this.renderer)

  constructor(private input: PaneObjectsInput) {}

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

  setInput(input: PaneObjectsInput): void {
    if (samePaneInputRefs(this.input, input)) return
    this.input = input
    this.recalculate()
    if (this.requestUpdate) this.requestUpdate()
  }

  private measureText(font: string, text: string): { width: number; height: number } {
    const result = measureObjectTextWithCache(this.textMeasureContext, font, text)
    this.textMeasureContext = result.context
    return result.size
  }

  private recalculate(): void {
    const recalcStart =
      typeof performance !== 'undefined' && typeof performance.now === 'function'
        ? performance.now()
        : 0
    if (!this.chart || !this.series) {
      this.renderData = null
      return
    }

    this.renderData = buildPaneObjectsRenderData({
      cache: this.cache,
      chart: this.chart,
      input: this.input,
      measureText: (font, text) => this.measureText(font, text),
      series: this.series,
    })

    if (recalcStart > 0) {
      recordChartPerf('objects_recalculate_ms', performance.now() - recalcStart)
    }
  }
}
