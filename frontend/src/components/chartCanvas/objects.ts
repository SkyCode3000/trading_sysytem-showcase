import {
  type DrawingUtils,
  type IChartApi,
  type IPrimitivePaneRenderer,
  type IPrimitivePaneView,
  type ISeriesPrimitiveBase,
  type LineStyle,
  type Logical,
  type SeriesAttachedParameter,
  type Time,
} from 'lightweight-charts'
import { TV_THEME, TV_THEME_FONT } from '../../chart/theme'
import type {
  BoxObject,
  LabelObject,
  LineFillObject,
  LineObject,
  PolylineObject,
  TableObject,
} from '../../lib/api'
import {
  colorFromRgba,
  isNaF64,
  isNaI64,
  resolveArrowStyle,
  resolveLabelPointer,
  resolveLineStyleCode,
  resolveXloc,
  resolveYloc,
  sizeToPx,
  textAlignFromCode,
  textFormatStyle,
  textValignFromCode,
  toTimestamp,
} from './helpers'
import type { CanvasRenderingTarget2D } from './rendering'
import type { AnySeriesApi } from './seriesTypes'

type RenderBgRect = { x: number; width: number; color: string }

type RenderLine = {
  id: number
  x1: number
  y1: number
  x2: number
  y2: number
  color: string
  width: number
  style: LineStyle
  arrowStart: boolean
  arrowEnd: boolean
}

type RenderLabel = {
  x: number
  y: number
  text: string
  bgColor: string
  textColor: string
  font: string
  align: CanvasTextAlign
  baseline: CanvasTextBaseline
  pointer: 'up' | 'down' | 'left' | 'right' | null
  paddingX: number
  paddingY: number
}

type RenderBox = {
  x1: number
  y1: number
  x2: number
  y2: number
  fillColor?: string
  borderColor?: string
  borderWidth: number
  borderStyle: LineStyle
  text?: {
    text: string
    color: string
    font: string
    align: CanvasTextAlign
    baseline: CanvasTextBaseline
    padding: number
  }
}

type RenderPolyline = {
  points: { x: number; y: number }[]
  lineColor: string
  lineWidth: number
  lineStyle: LineStyle
  fillColor?: string
  closed: boolean
}

type RenderLineFill = {
  points1: { x: number; y: number }[]
  points2: { x: number; y: number }[]
  color: string
}

type RenderTableCell = {
  col: number
  row: number
  colSpan: number
  rowSpan: number
  text: string
  textColor: string
  font: string
  align: CanvasTextAlign
  baseline: CanvasTextBaseline
  bgColor?: string
}

type RenderTable = {
  position: number
  columns: number
  rows: number
  bgcolor?: string
  frameColor?: string
  frameWidth: number
  borderColor?: string
  borderWidth: number
  colWidths: number[]
  rowHeights: number[]
  cells: RenderTableCell[]
}

type RenderData = {
  bgRects: RenderBgRect[]
  lines: RenderLine[]
  labels: RenderLabel[]
  boxes: RenderBox[]
  polylines: RenderPolyline[]
  linefills: RenderLineFill[]
  tables: RenderTable[]
  barSpacing: number
}

export type PaneObjectsInput = {
  bars: { time: number; open: number; high: number; low: number; close: number }[]
  barIndexOffset?: number
  bgcolors: (number | null)[]
  lines: LineObject[]
  labels: LabelObject[]
  boxes: BoxObject[]
  polylines: PolylineObject[]
  linefills: LineFillObject[]
  tables: TableObject[]
}

export const computeTableLayout = (table: TableObject): RenderTable => {
  const columns = Math.max(table.columns, 0)
  const rows = Math.max(table.rows, 0)
  const defaultWidth = 80
  const defaultHeight = 22
  const colWidths = new Array(columns).fill(defaultWidth)
  const rowHeights = new Array(rows).fill(defaultHeight)
  const cells: RenderTableCell[] = []

  const parseKey = (key: string) => {
    const parts = key.split(':')
    if (parts.length !== 2) return null
    const col = Number(parts[0])
    const row = Number(parts[1])
    if (!Number.isFinite(col) || !Number.isFinite(row)) return null
    return { col, row }
  }

  Object.entries(table.cells || {}).forEach(([key, cell]) => {
    const coords = parseKey(key)
    if (!coords) return
    const { col, row } = coords
    if (col < 0 || row < 0 || col >= columns || row >= rows) return
    const width = cell.width > 0 ? cell.width : defaultWidth
    const height = cell.height > 0 ? cell.height : defaultHeight
    colWidths[col] = Math.max(colWidths[col], width)
    rowHeights[row] = Math.max(rowHeights[row], height)
  })

  Object.entries(table.cells || {}).forEach(([key, cell]) => {
    const coords = parseKey(key)
    if (!coords) return
    const { col, row } = coords
    if (col < 0 || row < 0 || col >= columns || row >= rows) return
    if (
      cell.is_merged &&
      (cell.merge_start_col !== col || cell.merge_start_row !== row) &&
      cell.merge_start_col >= 0 &&
      cell.merge_start_row >= 0
    ) {
      return
    }

    const colSpan =
      cell.is_merged && cell.merge_end_col >= cell.merge_start_col
        ? cell.merge_end_col - cell.merge_start_col + 1
        : 1
    const rowSpan =
      cell.is_merged && cell.merge_end_row >= cell.merge_start_row
        ? cell.merge_end_row - cell.merge_start_row + 1
        : 1

    const textSize = sizeToPx(cell.text_size)
    const fontStyle = textFormatStyle(cell.text_formatting)
    const font = `${fontStyle} ${textSize}px ${TV_THEME_FONT}`
    cells.push({
      col,
      row,
      colSpan,
      rowSpan,
      text: cell.text ?? '',
      textColor: colorFromRgba(cell.text_color) ?? TV_THEME.textStrong,
      font,
      align: textAlignFromCode(cell.text_halign),
      baseline: textValignFromCode(cell.text_valign),
      bgColor: colorFromRgba(cell.bgcolor),
    })
  })

  return {
    position: table.position,
    columns,
    rows,
    bgcolor: colorFromRgba(table.bgcolor),
    frameColor: colorFromRgba(table.frame_color),
    frameWidth: Math.max(table.frame_width ?? 0, 0),
    borderColor: colorFromRgba(table.border_color),
    borderWidth: Math.max(table.border_width ?? 0, 0),
    colWidths,
    rowHeights,
    cells,
  }
}

export const collectPanePriceRange = (
  input: PaneObjectsInput
): { min: number; max: number } | null => {
  let min = Number.POSITIVE_INFINITY
  let max = Number.NEGATIVE_INFINITY
  const timeIndex = new Map<number, number>()
  input.bars.forEach((bar, index) => {
    timeIndex.set(bar.time, index)
  })

  const consider = (value: number) => {
    if (isNaF64(value)) return
    min = Math.min(min, value)
    max = Math.max(max, value)
  }

  input.lines.forEach((line) => {
    consider(line.y1)
    consider(line.y2)
  })
  input.boxes.forEach((box) => {
    consider(box.top)
    consider(box.bottom)
  })
  input.polylines.forEach((poly) => {
    poly.points.forEach((point) => consider(point.price))
  })
  input.labels.forEach((label) => {
    const yloc = resolveYloc(label.yloc)
    if (yloc === 'price') {
      consider(label.y)
      return
    }
    const xloc = resolveXloc(label.xloc)
    const index = xloc === 'bar_time' ? timeIndex.get(label.x) : Math.round(label.x)
    if (index === undefined || index < 0 || index >= input.bars.length) return
    const bar = input.bars[index]
    consider(yloc === 'abovebar' ? bar.high : bar.low)
  })

  if (!Number.isFinite(min) || !Number.isFinite(max)) return null
  return { min, max }
}

export const hasPaneObjects = (input: PaneObjectsInput) =>
  input.bgcolors.some((color) => color !== null && color !== undefined) ||
  input.lines.length > 0 ||
  input.labels.length > 0 ||
  input.boxes.length > 0 ||
  input.polylines.length > 0 ||
  input.linefills.length > 0 ||
  input.tables.length > 0

class PaneObjectsRenderer implements IPrimitivePaneRenderer {
  constructor(private readonly getData: () => RenderData | null) {}

  drawBackground(target: CanvasRenderingTarget2D): void {
    const data = this.getData()
    if (!data || data.bgRects.length === 0) return

    target.useMediaCoordinateSpace(({ context, mediaSize }) => {
      const ctx = context
      ctx.save()
      for (const rect of data.bgRects) {
        ctx.fillStyle = rect.color
        ctx.fillRect(rect.x - rect.width / 2, 0, rect.width, mediaSize.height)
      }
      ctx.restore()
    })
  }

  draw(target: CanvasRenderingTarget2D, utils?: DrawingUtils): void {
    const data = this.getData()
    if (!data) return

    target.useMediaCoordinateSpace(({ context, mediaSize }) => {
      const ctx = context
      ctx.save()

      for (const fill of data.linefills) {
        if (fill.points1.length < 2 || fill.points2.length < 2) continue
        ctx.beginPath()
        fill.points1.forEach((point, idx) => {
          if (idx === 0) ctx.moveTo(point.x, point.y)
          else ctx.lineTo(point.x, point.y)
        })
        for (let i = fill.points2.length - 1; i >= 0; i -= 1) {
          const point = fill.points2[i]
          ctx.lineTo(point.x, point.y)
        }
        ctx.closePath()
        ctx.fillStyle = fill.color
        ctx.fill()
      }

      for (const box of data.boxes) {
        const left = Math.min(box.x1, box.x2)
        const right = Math.max(box.x1, box.x2)
        const top = Math.min(box.y1, box.y2)
        const bottom = Math.max(box.y1, box.y2)
        if (box.fillColor) {
          ctx.fillStyle = box.fillColor
          ctx.fillRect(left, top, right - left, bottom - top)
        }
        if (box.borderColor && box.borderWidth > 0) {
          ctx.strokeStyle = box.borderColor
          ctx.lineWidth = box.borderWidth
          if (utils) utils.setLineStyle(ctx, box.borderStyle)
          ctx.strokeRect(left, top, right - left, bottom - top)
        }
        if (box.text && box.text.text) {
          ctx.fillStyle = box.text.color
          ctx.font = box.text.font
          ctx.textAlign = box.text.align
          ctx.textBaseline = box.text.baseline
          const padding = box.text.padding
          const textX =
            box.text.align === 'left'
              ? left + padding
              : box.text.align === 'right'
                ? right - padding
                : (left + right) / 2
          const textY =
            box.text.baseline === 'top'
              ? top + padding
              : box.text.baseline === 'bottom'
                ? bottom - padding
                : (top + bottom) / 2
          ctx.fillText(box.text.text, textX, textY)
        }
      }

      for (const poly of data.polylines) {
        if (poly.points.length < 2) continue
        ctx.beginPath()
        poly.points.forEach((point, idx) => {
          if (idx === 0) ctx.moveTo(point.x, point.y)
          else ctx.lineTo(point.x, point.y)
        })
        if (poly.closed) {
          ctx.closePath()
        }
        if (poly.fillColor && poly.closed) {
          ctx.fillStyle = poly.fillColor
          ctx.fill()
        }
        ctx.strokeStyle = poly.lineColor
        ctx.lineWidth = poly.lineWidth
        if (utils) utils.setLineStyle(ctx, poly.lineStyle)
        ctx.stroke()
      }

      for (const line of data.lines) {
        ctx.beginPath()
        ctx.moveTo(line.x1, line.y1)
        ctx.lineTo(line.x2, line.y2)
        ctx.strokeStyle = line.color
        ctx.lineWidth = line.width
        if (utils) utils.setLineStyle(ctx, line.style)
        ctx.stroke()

        const drawArrow = (x: number, y: number, angle: number) => {
          const size = Math.max(6, line.width * 3)
          ctx.save()
          ctx.translate(x, y)
          ctx.rotate(angle)
          ctx.beginPath()
          ctx.moveTo(0, 0)
          ctx.lineTo(-size, size / 2)
          ctx.lineTo(-size, -size / 2)
          ctx.closePath()
          ctx.fillStyle = line.color
          ctx.fill()
          ctx.restore()
        }

        if (line.arrowStart || line.arrowEnd) {
          const angle = Math.atan2(line.y2 - line.y1, line.x2 - line.x1)
          if (line.arrowStart) {
            drawArrow(line.x1, line.y1, angle + Math.PI)
          }
          if (line.arrowEnd) {
            drawArrow(line.x2, line.y2, angle)
          }
        }
      }

      for (const label of data.labels) {
        if (!label.text) continue
        ctx.font = label.font
        const metrics = ctx.measureText(label.text)
        const width = metrics.width + label.paddingX * 2
        const height =
          metrics.actualBoundingBoxAscent + metrics.actualBoundingBoxDescent + label.paddingY * 2
        let left = label.x - width / 2
        let top = label.y - height / 2
        if (label.pointer === 'up') {
          top -= height / 2
        } else if (label.pointer === 'down') {
          top += height / 2
        } else if (label.pointer === 'left') {
          left -= width / 2
        } else if (label.pointer === 'right') {
          left += width / 2
        }

        ctx.fillStyle = label.bgColor
        const radius = 3
        ctx.beginPath()
        ctx.moveTo(left + radius, top)
        ctx.lineTo(left + width - radius, top)
        ctx.quadraticCurveTo(left + width, top, left + width, top + radius)
        ctx.lineTo(left + width, top + height - radius)
        ctx.quadraticCurveTo(left + width, top + height, left + width - radius, top + height)
        ctx.lineTo(left + radius, top + height)
        ctx.quadraticCurveTo(left, top + height, left, top + height - radius)
        ctx.lineTo(left, top + radius)
        ctx.quadraticCurveTo(left, top, left + radius, top)
        ctx.closePath()
        ctx.fill()

        if (label.pointer) {
          const pointerSize = 6
          ctx.beginPath()
          if (label.pointer === 'up') {
            ctx.moveTo(label.x, top)
            ctx.lineTo(label.x - pointerSize, top - pointerSize)
            ctx.lineTo(label.x + pointerSize, top - pointerSize)
          } else if (label.pointer === 'down') {
            ctx.moveTo(label.x, top + height)
            ctx.lineTo(label.x - pointerSize, top + height + pointerSize)
            ctx.lineTo(label.x + pointerSize, top + height + pointerSize)
          } else if (label.pointer === 'left') {
            ctx.moveTo(left, label.y)
            ctx.lineTo(left - pointerSize, label.y - pointerSize)
            ctx.lineTo(left - pointerSize, label.y + pointerSize)
          } else if (label.pointer === 'right') {
            ctx.moveTo(left + width, label.y)
            ctx.lineTo(left + width + pointerSize, label.y - pointerSize)
            ctx.lineTo(left + width + pointerSize, label.y + pointerSize)
          }
          ctx.closePath()
          ctx.fill()
        }

        ctx.fillStyle = label.textColor
        ctx.textAlign = label.align
        ctx.textBaseline = label.baseline
        const textX =
          label.align === 'left'
            ? left + label.paddingX
            : label.align === 'right'
              ? left + width - label.paddingX
              : left + width / 2
        const textY =
          label.baseline === 'top'
            ? top + label.paddingY
            : label.baseline === 'bottom'
              ? top + height - label.paddingY
              : top + height / 2
        ctx.fillText(label.text, textX, textY)
      }

      for (const table of data.tables) {
        const totalWidth = table.colWidths.reduce((sum, value) => sum + value, 0)
        const totalHeight = table.rowHeights.reduce((sum, value) => sum + value, 0)
        const margin = 12
        let originX = margin
        let originY = margin
        switch (table.position) {
          case 1:
            originX = (mediaSize.width - totalWidth) / 2
            break
          case 2:
            originX = mediaSize.width - totalWidth - margin
            break
          case 3:
            originY = (mediaSize.height - totalHeight) / 2
            break
          case 4:
            originX = (mediaSize.width - totalWidth) / 2
            originY = (mediaSize.height - totalHeight) / 2
            break
          case 5:
            originX = mediaSize.width - totalWidth - margin
            originY = (mediaSize.height - totalHeight) / 2
            break
          case 6:
            originY = mediaSize.height - totalHeight - margin
            break
          case 7:
            originX = (mediaSize.width - totalWidth) / 2
            originY = mediaSize.height - totalHeight - margin
            break
          case 8:
            originX = mediaSize.width - totalWidth - margin
            originY = mediaSize.height - totalHeight - margin
            break
          default:
            break
        }

        if (table.bgcolor) {
          ctx.fillStyle = table.bgcolor
          ctx.fillRect(originX, originY, totalWidth, totalHeight)
        }

        if (table.frameColor && table.frameWidth > 0) {
          ctx.strokeStyle = table.frameColor
          ctx.lineWidth = table.frameWidth
          ctx.strokeRect(originX, originY, totalWidth, totalHeight)
        }

        let yCursor = originY
        for (let row = 0; row < table.rows; row += 1) {
          let xCursor = originX
          for (let col = 0; col < table.columns; col += 1) {
            const cellWidth = table.colWidths[col] || 0
            const cellHeight = table.rowHeights[row] || 0
            if (table.borderColor && table.borderWidth > 0) {
              ctx.strokeStyle = table.borderColor
              ctx.lineWidth = table.borderWidth
              ctx.strokeRect(xCursor, yCursor, cellWidth, cellHeight)
            }
            xCursor += cellWidth
          }
          yCursor += table.rowHeights[row] || 0
        }

        for (const cell of table.cells) {
          let cellX = originX
          let cellY = originY
          for (let col = 0; col < cell.col; col += 1) {
            cellX += table.colWidths[col] || 0
          }
          for (let row = 0; row < cell.row; row += 1) {
            cellY += table.rowHeights[row] || 0
          }
          let cellWidth = 0
          let cellHeight = 0
          for (let col = 0; col < cell.colSpan; col += 1) {
            cellWidth += table.colWidths[cell.col + col] || 0
          }
          for (let row = 0; row < cell.rowSpan; row += 1) {
            cellHeight += table.rowHeights[cell.row + row] || 0
          }
          if (cell.bgColor) {
            ctx.fillStyle = cell.bgColor
            ctx.fillRect(cellX, cellY, cellWidth, cellHeight)
          }
          if (cell.text) {
            ctx.fillStyle = cell.textColor
            ctx.font = cell.font
            ctx.textAlign = cell.align
            ctx.textBaseline = cell.baseline
            const padding = 6
            const textX =
              cell.align === 'left'
                ? cellX + padding
                : cell.align === 'right'
                  ? cellX + cellWidth - padding
                  : cellX + cellWidth / 2
            const textY =
              cell.baseline === 'top'
                ? cellY + padding
                : cell.baseline === 'bottom'
                  ? cellY + cellHeight - padding
                  : cellY + cellHeight / 2
            ctx.fillText(cell.text, textX, textY)
          }
        }
      }

      ctx.restore()
    })
  }
}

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
    this.input = input
    this.recalculate()
    if (this.requestUpdate) this.requestUpdate()
  }

  private recalculate(): void {
    if (!this.chart || !this.series) {
      this.renderData = null
      return
    }

    const timeScale = this.chart.timeScale()
    const barSpacing = timeScale.options().barSpacing
    const visibleRange = timeScale.getVisibleLogicalRange()
    const toCoord = (value: number | null) => (value === null ? null : Number(value))
    const leftX = visibleRange ? toCoord(timeScale.logicalToCoordinate(visibleRange.from)) : null
    const rightX = visibleRange ? toCoord(timeScale.logicalToCoordinate(visibleRange.to)) : null
    const timeIndex = new Map<number, number>()
    this.input.bars.forEach((bar, index) => {
      timeIndex.set(bar.time, index)
    })

    const barIndexOffsetValue = Number.isFinite(this.input.barIndexOffset)
      ? (this.input.barIndexOffset as number)
      : 0

    const resolveX = (x: number, xloc?: string | null) => {
      if (isNaI64(x)) return null
      const loc = resolveXloc(xloc)
      if (loc === 'bar_time') {
        return toCoord(timeScale.timeToCoordinate(toTimestamp(x)))
      }
      return toCoord(timeScale.logicalToCoordinate((x - barIndexOffsetValue) as unknown as Logical))
    }

    const resolveBarIndex = (x: number, xloc?: string | null) => {
      if (isNaI64(x)) return null
      const loc = resolveXloc(xloc)
      if (loc === 'bar_time') {
        return timeIndex.get(x) ?? null
      }
      return Math.round(x - barIndexOffsetValue)
    }

    const resolvePrice = (value: number) => {
      if (isNaF64(value)) return null
      return toCoord(this.series?.priceToCoordinate(value) ?? null)
    }

    const bgRects: RenderBgRect[] = []
    this.input.bgcolors.forEach((color, index) => {
      if (color === null || color === undefined) return
      const time = this.input.bars[index]?.time
      if (time === undefined) return
      const x = toCoord(timeScale.timeToCoordinate(toTimestamp(time)))
      if (x === null) return
      bgRects.push({
        x,
        width: barSpacing,
        color: colorFromRgba(color) ?? TV_THEME.surface,
      })
    })

    const lines: RenderLine[] = []
    const lineMap = new Map<number, RenderLine>()
    this.input.lines.forEach((line) => {
      const x1 = resolveX(line.x1, line.xloc)
      const x2 = resolveX(line.x2, line.xloc)
      const y1 = resolvePrice(line.y1)
      const y2 = resolvePrice(line.y2)
      if (x1 === null || x2 === null || y1 === null || y2 === null) return

      let x1c = x1
      let y1c = y1
      let x2c = x2
      let y2c = y2

      const extend = line.extend ?? 0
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

      const arrows = resolveArrowStyle(line.style ?? 5)
      const rendered: RenderLine = {
        id: line.id,
        x1: x1c,
        y1: y1c,
        x2: x2c,
        y2: y2c,
        color: colorFromRgba(line.color) ?? TV_THEME.textStrong,
        width: Math.max(line.width ?? 1, 1),
        style: resolveLineStyleCode(line.style),
        arrowStart: arrows.start,
        arrowEnd: arrows.end,
      }
      lines.push(rendered)
      lineMap.set(line.id, rendered)
    })

    const labels: RenderLabel[] = []
    this.input.labels.forEach((label) => {
      const x = resolveX(label.x, label.xloc)
      if (x === null) return
      let yValue = label.y
      const yloc = resolveYloc(label.yloc)
      if (yloc !== 'price') {
        const barIndex = resolveBarIndex(label.x, label.xloc)
        if (barIndex !== null && barIndex >= 0 && barIndex < this.input.bars.length) {
          const bar = this.input.bars[barIndex]
          yValue = yloc === 'abovebar' ? bar.high : bar.low
        }
      }
      const y = resolvePrice(yValue)
      if (y === null) return

      const fontSize = sizeToPx(label.size)
      const fontStyle = textFormatStyle(label.text_formatting)
      const font = `${fontStyle} ${fontSize}px ${TV_THEME_FONT}`
      labels.push({
        x,
        y,
        text: label.text ?? '',
        bgColor: colorFromRgba(label.color) ?? TV_THEME.up,
        textColor: colorFromRgba(label.textcolor) ?? TV_THEME.textStrong,
        font,
        align: textAlignFromCode(label.textalign),
        baseline: 'middle',
        pointer: resolveLabelPointer(label.style),
        paddingX: 6,
        paddingY: 4,
      })
    })

    const boxes: RenderBox[] = []
    this.input.boxes.forEach((box) => {
      const x1 = resolveX(box.left, box.xloc)
      const x2 = resolveX(box.right, box.xloc)
      const y1 = resolvePrice(box.top)
      const y2 = resolvePrice(box.bottom)
      if (x1 === null || x2 === null || y1 === null || y2 === null) return

      let left = x1
      let right = x2
      const extend = box.extend ?? 0
      if (extend !== 0 && leftX !== null && rightX !== null) {
        if (extend === 1 || extend === 3) left = leftX
        if (extend === 2 || extend === 3) right = rightX
      }

      const textSize = sizeToPx(box.text_size)
      const textStyle = textFormatStyle(box.text_formatting)
      const font = `${textStyle} ${textSize}px ${TV_THEME_FONT}`
      boxes.push({
        x1: left,
        y1,
        x2: right,
        y2,
        fillColor: colorFromRgba(box.bgcolor),
        borderColor: colorFromRgba(box.border_color),
        borderWidth: Math.max(box.border_width ?? 1, 0),
        borderStyle: resolveLineStyleCode(box.border_style),
        text: box.text
          ? {
              text: box.text,
              color: colorFromRgba(box.text_color) ?? TV_THEME.textStrong,
              font,
              align: textAlignFromCode(box.text_halign),
              baseline: textValignFromCode(box.text_valign),
              padding: 6,
            }
          : undefined,
      })
    })

    const polylines: RenderPolyline[] = []
    this.input.polylines.forEach((poly) => {
      const points: { x: number; y: number }[] = []
      poly.points.forEach((point) => {
        const xValue = resolveXloc(poly.xloc) === 'bar_time' ? point.time : point.index
        if (isNaI64(xValue) || isNaF64(point.price)) return
        const x = resolveX(xValue, poly.xloc)
        const y = resolvePrice(point.price)
        if (x === null || y === null) return
        points.push({ x, y })
      })
      if (points.length < 2) return
      polylines.push({
        points,
        lineColor: colorFromRgba(poly.line_color) ?? TV_THEME.textStrong,
        lineWidth: Math.max(poly.line_width ?? 1, 1),
        lineStyle: resolveLineStyleCode(poly.line_style),
        fillColor: colorFromRgba(poly.fill_color),
        closed: poly.closed,
      })
    })

    const linefills: RenderLineFill[] = []
    this.input.linefills.forEach((fill) => {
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
        color: colorFromRgba(fill.color) ?? TV_THEME.textStrong,
      })
    })

    const tables: RenderTable[] = this.input.tables.map((table) => computeTableLayout(table))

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
  }
}
