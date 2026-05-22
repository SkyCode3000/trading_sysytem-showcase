import type { LineStyle } from 'lightweight-charts'
import type {
  BoxObject,
  LabelObject,
  LineFillObject,
  LineObject,
  PolylineObject,
  TableObject,
} from '../../lib/api'
import type { ObjectLabelStyle } from './helpers'
export type RenderBgRect = { left: number; right: number; color: string }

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
  lines: string[]
  bgColor: string
  textColor: string
  font: string
  fontSize: number
  lineHeight: number
  align: CanvasTextAlign
  baseline: CanvasTextBaseline
  style: ObjectLabelStyle
  width: number
  height: number
  left: number
  top: number
  textX: number
  textY: number
  markerX: number
  markerY: number
  markerSize: number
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
    wrap: boolean
  }
}

export type RenderPolyline = {
  points: { x: number; y: number }[]
  lineColor: string
  lineWidth: number
  lineStyle: LineStyle
  fillColor?: string
  closed: boolean
  curved: boolean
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
  lines: string[]
  bgColor: string
  textColor: string
  font: string
  fontSize: number
  lineHeight: number
  align: CanvasTextAlign
  style: ObjectLabelStyle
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
    wrap: boolean
  }
}

export type PreparedPolyline = {
  source: PolylineObject
  lineColor: string
  lineWidth: number
  lineStyle: LineStyle
  fillColor?: string
  closed: boolean
  curved: boolean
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
