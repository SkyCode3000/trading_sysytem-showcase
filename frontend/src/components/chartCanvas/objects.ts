import {
  type IChartApi,
  type IPrimitivePaneRenderer,
  type IPrimitivePaneView,
  type ISeriesPrimitiveBase,
  type Logical,
  type SeriesAttachedParameter,
  type Time,
} from 'lightweight-charts'
import {
  isNaF64,
  isNaI64,
  resolveXloc,
  toTimestamp,
} from './helpers'
import type { AnySeriesApi } from './seriesTypes'
import { recordChartPerf } from './perf'
import { computeTableLayout } from './objectTableLayout'
import { samePaneInputRefs } from './objectsInput'
import { PaneObjectsRenderer } from './objectsRenderer'
import type {
  PaneObjectsInput,
  PreparedBox,
  PreparedLabel,
  PreparedLine,
  PreparedLineFill,
  PreparedPolyline,
  RenderBgRect,
  RenderBox,
  RenderData,
  RenderLabel,
  RenderLine,
  RenderLineFill,
  RenderPolyline,
  RenderTable,
} from './objectsTypes'
import {
  preparePaneBgcolors,
  preparePaneBoxes,
  preparePaneLabels,
  preparePaneLineFills,
  preparePaneLines,
  preparePanePolylines,
} from './objectsPrepare'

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
  private cachedTimeIndexBars: PaneObjectsInput['bars'] | null = null
  private cachedTimeIndex = new Map<number, number>()
  private cachedBarTimesSource: PaneObjectsInput['bars'] | null = null
  private cachedBarTimestamps: number[] = []
  private cachedTimeTimestamps = new Map<number, number>()
  private cachedBgcolorsSource: (number | null)[] | null = null
  private cachedPreparedBgcolors: (string | null)[] = []
  private cachedTablesSource: PaneObjectsInput['tables'] | null = null
  private cachedTables: RenderTable[] = []
  private cachedPreparedLinesSource: PaneObjectsInput['lines'] | null = null
  private cachedPreparedLines: PreparedLine[] = []
  private cachedPreparedLabelsSource: PaneObjectsInput['labels'] | null = null
  private cachedPreparedLabels: PreparedLabel[] = []
  private cachedPreparedBoxesSource: PaneObjectsInput['boxes'] | null = null
  private cachedPreparedBoxes: PreparedBox[] = []
  private cachedPreparedPolylinesSource: PaneObjectsInput['polylines'] | null = null
  private cachedPreparedPolylines: PreparedPolyline[] = []
  private cachedPreparedLinefillsSource: PaneObjectsInput['linefills'] | null = null
  private cachedPreparedLinefills: PreparedLineFill[] = []
  private textMeasureContext: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null = null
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
    if (!this.textMeasureContext) {
      const canvas =
        typeof OffscreenCanvas !== 'undefined'
          ? new OffscreenCanvas(1, 1)
          : typeof document !== 'undefined'
            ? document.createElement('canvas')
            : null
      this.textMeasureContext = canvas
        ? ((canvas.getContext('2d') as
            | CanvasRenderingContext2D
            | OffscreenCanvasRenderingContext2D
            | null) ?? null)
        : null
    }
    const ctx = this.textMeasureContext
    if (!ctx) {
      return { width: Math.max(12, text.length * 7), height: 16 }
    }
    ctx.font = font
    const metrics = ctx.measureText(text)
    return {
      width: metrics.width,
      height: metrics.actualBoundingBoxAscent + metrics.actualBoundingBoxDescent,
    }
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

    const timeScale = this.chart.timeScale()
    const barSpacing = timeScale.options().barSpacing
    const visibleRange = timeScale.getVisibleLogicalRange()
    const toCoord = (value: number | null) => (value === null ? null : Number(value))
    const timeCoordCache = new Map<number, number | null>()
    const logicalCoordCache = new Map<number, number | null>()
    const priceCoordCache = new Map<number, number | null>()
    const leftX = visibleRange ? toCoord(timeScale.logicalToCoordinate(visibleRange.from)) : null
    const rightX = visibleRange ? toCoord(timeScale.logicalToCoordinate(visibleRange.to)) : null
    if (this.cachedTimeIndexBars !== this.input.bars) {
      const nextTimeIndex = new Map<number, number>()
      this.input.bars.forEach((bar, index) => {
        nextTimeIndex.set(bar.time, index)
      })
      this.cachedTimeIndex = nextTimeIndex
      this.cachedTimeIndexBars = this.input.bars
    }
    if (this.cachedBarTimesSource !== this.input.bars) {
      this.cachedBarTimestamps = this.input.bars.map((bar) => toTimestamp(bar.time))
      this.cachedTimeTimestamps = new Map(
        this.input.bars.map((bar, index) => [bar.time, this.cachedBarTimestamps[index]])
      )
      this.cachedBarTimesSource = this.input.bars
    }
    const timeIndex = this.cachedTimeIndex

    const barIndexOffsetValue = Number.isFinite(this.input.barIndexOffset)
      ? (this.input.barIndexOffset as number)
      : 0

    const resolveX = (x: number, xloc?: string | null) => {
      if (isNaI64(x)) return null
      const loc = resolveXloc(xloc)
      if (loc === 'bar_time') {
        if (timeCoordCache.has(x)) return timeCoordCache.get(x) ?? null
        let ts = this.cachedTimeTimestamps.get(x)
        if (ts === undefined) {
          ts = toTimestamp(x)
          this.cachedTimeTimestamps.set(x, ts)
        }
        const value = toCoord(timeScale.timeToCoordinate(ts as Time))
        timeCoordCache.set(x, value)
        return value
      }
      const logical = x + barIndexOffsetValue
      if (logicalCoordCache.has(logical)) return logicalCoordCache.get(logical) ?? null
      const value = toCoord(timeScale.logicalToCoordinate(logical as unknown as Logical))
      logicalCoordCache.set(logical, value)
      return value
    }

    const resolvePrice = (value: number) => {
      if (isNaF64(value)) return null
      if (priceCoordCache.has(value)) return priceCoordCache.get(value) ?? null
      const resolved = toCoord(this.series?.priceToCoordinate(value) ?? null)
      priceCoordCache.set(value, resolved)
      return resolved
    }

    if (this.cachedBgcolorsSource !== this.input.bgcolors) {
      this.cachedPreparedBgcolors = preparePaneBgcolors(this.input.bgcolors)
      this.cachedBgcolorsSource = this.input.bgcolors
    }

    const bgRects: RenderBgRect[] = []
    this.cachedPreparedBgcolors.forEach((color, index) => {
      if (color === null || color === undefined) return
      const shiftedIndex = index + barIndexOffsetValue
      if (shiftedIndex < 0 || shiftedIndex >= this.input.bars.length) return
      const time = this.input.bars[shiftedIndex]?.time
      if (time === undefined) return
      const x = toCoord(
        timeScale.timeToCoordinate(
          ((this.cachedBarTimestamps[shiftedIndex] ?? toTimestamp(time)) as Time)
        )
      )
      if (x === null) return
      bgRects.push({
        x,
        width: barSpacing,
        color,
      })
    })

    if (this.cachedPreparedLinesSource !== this.input.lines) {
      this.cachedPreparedLines = preparePaneLines(this.input.lines)
      this.cachedPreparedLinesSource = this.input.lines
    }

    const lines: RenderLine[] = []
    const needsLineMap = this.input.linefills.length > 0
    const lineMap = needsLineMap ? new Map<number, RenderLine>() : null
    this.cachedPreparedLines.forEach((prepared) => {
      const line = prepared.source
      const x1 = resolveX(line.x1, prepared.xloc)
      const x2 = resolveX(line.x2, prepared.xloc)
      const y1 = resolvePrice(line.y1)
      const y2 = resolvePrice(line.y2)
      if (x1 === null || x2 === null || y1 === null || y2 === null) return

      let x1c = x1
      let y1c = y1
      let x2c = x2
      let y2c = y2

      const extend = prepared.extend
      if (extend !== 0 && x1 !== x2 && leftX !== null && rightX !== null) {
        const slope = (y2 - y1) / (x2 - x1)
        if (extend === 1 || extend === 3) {
          x1c = leftX
          y1c = y1 + slope * (leftX - x1)
        }
        if (extend === 2 || extend === 3) {
          x2c = rightX
          y2c = y1 + slope * (rightX - x1)
        }
      }

      const rendered: RenderLine = {
        id: line.id,
        x1: x1c,
        y1: y1c,
        x2: x2c,
        y2: y2c,
        color: prepared.color,
        width: prepared.width,
        style: prepared.style,
        arrowStart: prepared.arrowStart,
        arrowEnd: prepared.arrowEnd,
      }
      lines.push(rendered)
      lineMap?.set(line.id, rendered)
    })

    if (this.cachedPreparedLabelsSource !== this.input.labels) {
      this.cachedPreparedLabels = preparePaneLabels(
        this.input.labels,
        (font, text) => this.measureText(font, text),
      )
      this.cachedPreparedLabelsSource = this.input.labels
    }

    const labels: RenderLabel[] = []
    this.cachedPreparedLabels.forEach((prepared) => {
      const label = prepared.source
      const x = resolveX(label.x, prepared.xloc)
      if (x === null) return
      let yValue = label.y
      const yloc = prepared.yloc
      if (yloc !== 'price') {
        const barIndex =
          prepared.xloc === 'bar_time'
            ? timeIndex.get(label.x) ?? null
            : Math.round(label.x + barIndexOffsetValue)
        if (barIndex !== null && barIndex >= 0 && barIndex < this.input.bars.length) {
          const bar = this.input.bars[barIndex]
          yValue = yloc === 'abovebar' ? bar.high : bar.low
        }
      }
      const y = resolvePrice(yValue)
      if (y === null) return
      const width = prepared.width
      const height = prepared.height
      let left = x - width / 2
      let top = y - height / 2
      if (prepared.pointer === 'up') {
        top -= height / 2
      } else if (prepared.pointer === 'down') {
        top += height / 2
      } else if (prepared.pointer === 'left') {
        left -= width / 2
      } else if (prepared.pointer === 'right') {
        left += width / 2
      }
      const pointerSize = 6
      const pointerPoints =
        prepared.pointer === 'up'
          ? ([x, top, x - pointerSize, top - pointerSize, x + pointerSize, top - pointerSize] as [
              number,
              number,
              number,
              number,
              number,
              number,
            ])
          : prepared.pointer === 'down'
            ? ([
                x,
                top + height,
                x - pointerSize,
                top + height + pointerSize,
                x + pointerSize,
                top + height + pointerSize,
              ] as [number, number, number, number, number, number])
            : prepared.pointer === 'left'
              ? ([left, y, left - pointerSize, y - pointerSize, left - pointerSize, y + pointerSize] as [
                  number,
                  number,
                  number,
                  number,
                  number,
                  number,
                ])
              : prepared.pointer === 'right'
                ? ([
                    left + width,
                    y,
                    left + width + pointerSize,
                    y - pointerSize,
                    left + width + pointerSize,
                    y + pointerSize,
                  ] as [number, number, number, number, number, number])
                : undefined
      const textX =
        prepared.align === 'left'
          ? left + prepared.paddingX
          : prepared.align === 'right'
            ? left + width - prepared.paddingX
            : left + width / 2
      const textY = top + height / 2

      labels.push({
        text: prepared.text,
        bgColor: prepared.bgColor,
        textColor: prepared.textColor,
        font: prepared.font,
        align: prepared.align,
        baseline: 'middle',
        width,
        height,
        left,
        top,
        textX,
        textY,
        pointerPoints,
      })
    })

    if (this.cachedPreparedBoxesSource !== this.input.boxes) {
      this.cachedPreparedBoxes = preparePaneBoxes(this.input.boxes)
      this.cachedPreparedBoxesSource = this.input.boxes
    }

    const boxes: RenderBox[] = []
    this.cachedPreparedBoxes.forEach((prepared) => {
      const box = prepared.source
      const x1 = resolveX(box.left, prepared.xloc)
      const x2 = resolveX(box.right, prepared.xloc)
      const y1 = resolvePrice(box.top)
      const y2 = resolvePrice(box.bottom)
      if (x1 === null || x2 === null || y1 === null || y2 === null) return

      let left = x1
      let right = x2
      const extend = prepared.extend
      if (extend !== 0 && leftX !== null && rightX !== null) {
        if (extend === 1 || extend === 3) left = leftX
        if (extend === 2 || extend === 3) right = rightX
      }

      boxes.push({
        x1: left,
        y1,
        x2: right,
        y2,
        fillColor: prepared.fillColor,
        borderColor: prepared.borderColor,
        borderWidth: prepared.borderWidth,
        borderStyle: prepared.borderStyle,
        text: prepared.text,
      })
    })

    if (this.cachedPreparedPolylinesSource !== this.input.polylines) {
      this.cachedPreparedPolylines = preparePanePolylines(this.input.polylines)
      this.cachedPreparedPolylinesSource = this.input.polylines
    }

    const polylines: RenderPolyline[] = []
    this.cachedPreparedPolylines.forEach((prepared) => {
      const poly = prepared.source
      const points: { x: number; y: number }[] = []
      poly.points.forEach((point) => {
        const xValue = prepared.xloc === 'bar_time' ? point.time : point.index
        if (isNaI64(xValue) || isNaF64(point.price)) return
        const x = resolveX(xValue, prepared.xloc)
        const y = resolvePrice(point.price)
        if (x === null || y === null) return
        points.push({ x, y })
      })
      if (points.length < 2) return
      polylines.push({
        points,
        lineColor: prepared.lineColor,
        lineWidth: prepared.lineWidth,
        lineStyle: prepared.lineStyle,
        fillColor: prepared.fillColor,
        closed: prepared.closed,
      })
    })

    const linefills: RenderLineFill[] = []
    if (lineMap) {
      if (this.cachedPreparedLinefillsSource !== this.input.linefills) {
        this.cachedPreparedLinefills = preparePaneLineFills(this.input.linefills)
        this.cachedPreparedLinefillsSource = this.input.linefills
      }
      this.cachedPreparedLinefills.forEach((prepared) => {
        const fill = prepared.source
        const line1 = lineMap.get(fill.line1)
        const line2 = lineMap.get(fill.line2)
        if (!line1 || !line2) return
        linefills.push({
          points1: [
            { x: line1.x1, y: line1.y1 },
            { x: line1.x2, y: line1.y2 },
          ],
          points2: [
            { x: line2.x1, y: line2.y1 },
            { x: line2.x2, y: line2.y2 },
          ],
          color: prepared.color,
        })
      })
    }

    const tables: RenderTable[] =
      this.cachedTablesSource === this.input.tables
        ? this.cachedTables
        : this.input.tables.map((table) => computeTableLayout(table))
    if (this.cachedTablesSource !== this.input.tables) {
      this.cachedTablesSource = this.input.tables
      this.cachedTables = tables
    }

    this.renderData = {
      bgRects,
      lines,
      labels,
      boxes,
      polylines,
      linefills,
      tables,
      barSpacing,
    }
    if (recalcStart > 0) {
      recordChartPerf('objects_recalculate_ms', performance.now() - recalcStart)
    }
  }
}
