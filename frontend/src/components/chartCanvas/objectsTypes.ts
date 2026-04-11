import type { LineStyle } from 'lightweight-charts'
import type {
  BoxObject,
  LabelObject,
  LineFillObject,
  LineObject,
  PolylineObject,
  TableObject,
} from '../../lib/api'
export type RenderBgRect = { x: number; width: number; color: string }

export type RenderLine = {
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

export type RenderLabel = {
  text: string
  bgColor: string
  textColor: string
  font: string
  align: CanvasTextAlign
  baseline: CanvasTextBaseline
  width: number
  height: number
  left: number
  top: number
  textX: number
  textY: number
  pointerPoints?: [number, number, number, number, number, number]
}

export type RenderBox = {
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

export type RenderPolyline = {
  points: { x: number; y: number }[]
  lineColor: string
  lineWidth: number
  lineStyle: LineStyle
  fillColor?: string
  closed: boolean
}

export type RenderLineFill = {
  points1: { x: number; y: number }[]
  points2: { x: number; y: number }[]
  color: string
}

export type RenderTableCell = {
  col: number
  row: number
  colSpan: number
  rowSpan: number
  x: number
  y: number
  width: number
  height: number
  text: string
  textColor: string
  font: string
  align: CanvasTextAlign
  baseline: CanvasTextBaseline
  bgColor?: string
}

export type RenderTable = {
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
  totalWidth: number
  totalHeight: number
  cells: RenderTableCell[]
  bitmap?: HTMLCanvasElement | OffscreenCanvas
}

export type RenderData = {
  bgRects: RenderBgRect[]
  lines: RenderLine[]
  labels: RenderLabel[]
  boxes: RenderBox[]
  polylines: RenderPolyline[]
  linefills: RenderLineFill[]
  tables: RenderTable[]
  barSpacing: number
}

export type PreparedLine = {
  source: LineObject
  color: string
  width: number
  style: LineStyle
  arrowStart: boolean
  arrowEnd: boolean
  xloc: 'bar_index' | 'bar_time'
  extend: number
}

export type PreparedLabel = {
  source: LabelObject
  text: string
  bgColor: string
  textColor: string
  font: string
  align: CanvasTextAlign
  pointer: 'up' | 'down' | 'left' | 'right' | null
  paddingX: number
  paddingY: number
  width: number
  height: number
  xloc: 'bar_index' | 'bar_time'
  yloc: 'price' | 'abovebar' | 'belowbar'
}

export type PreparedBox = {
  source: BoxObject
  fillColor?: string
  borderColor?: string
  borderWidth: number
  borderStyle: LineStyle
  xloc: 'bar_index' | 'bar_time'
  extend: number
  text?: {
    text: string
    color: string
    font: string
    align: CanvasTextAlign
    baseline: CanvasTextBaseline
    padding: number
  }
}

export type PreparedPolyline = {
  source: PolylineObject
  lineColor: string
  lineWidth: number
  lineStyle: LineStyle
  fillColor?: string
  closed: boolean
  xloc: 'bar_index' | 'bar_time'
}

export type PreparedLineFill = {
  source: LineFillObject
  color: string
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
