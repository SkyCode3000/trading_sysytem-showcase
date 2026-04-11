import { TV_THEME, TV_THEME_FONT } from '../../chart/theme'
import type {
  BoxObject,
  LabelObject,
  LineFillObject,
  LineObject,
  PolylineObject,
} from '../../lib/api'
import {
  colorFromRgba,
  resolveArrowStyle,
  resolveLabelPointer,
  resolveLineStyleCode,
  resolveXloc,
  resolveYloc,
  sizeToPx,
  textAlignFromCode,
  textFormatStyle,
  textValignFromCode,
} from './helpers'
import type {
  PreparedBox,
  PreparedLabel,
  PreparedLine,
  PreparedLineFill,
  PreparedPolyline,
} from './objectsTypes'

export type MeasureObjectText = (
  font: string,
  text: string,
) => { width: number; height: number }

export const preparePaneBgcolors = (bgcolors: (number | null)[]) =>
  bgcolors.map((color) =>
    color === null || color === undefined ? null : (colorFromRgba(color) ?? TV_THEME.surface),
  )

export const preparePaneLines = (lines: LineObject[]): PreparedLine[] =>
  lines.map((line) => {
    const arrows = resolveArrowStyle(line.style ?? 5)
    return {
      source: line,
      color: colorFromRgba(line.color) ?? TV_THEME.textStrong,
      width: Math.max(line.width ?? 1, 1),
      style: resolveLineStyleCode(line.style),
      arrowStart: arrows.start,
      arrowEnd: arrows.end,
      xloc: resolveXloc(line.xloc),
      extend: line.extend ?? 0,
    }
  })

export const preparePaneLabels = (
  labels: LabelObject[],
  measureText: MeasureObjectText,
): PreparedLabel[] =>
  labels.map((label) => {
    const fontSize = sizeToPx(label.size)
    const fontStyle = textFormatStyle(label.text_formatting)
    const font = `${fontStyle} ${fontSize}px ${TV_THEME_FONT}`
    const measured = measureText(font, label.text ?? '')
    return {
      source: label,
      text: label.text ?? '',
      bgColor: colorFromRgba(label.color) ?? TV_THEME.up,
      textColor: colorFromRgba(label.textcolor) ?? TV_THEME.textStrong,
      font,
      align: textAlignFromCode(label.textalign),
      pointer: resolveLabelPointer(label.style),
      paddingX: 6,
      paddingY: 4,
      width: measured.width + 12,
      height: measured.height + 8,
      xloc: resolveXloc(label.xloc),
      yloc: resolveYloc(label.yloc),
    }
  })

export const preparePaneBoxes = (boxes: BoxObject[]): PreparedBox[] =>
  boxes.map((box) => {
    const textSize = sizeToPx(box.text_size)
    const textStyle = textFormatStyle(box.text_formatting)
    const font = `${textStyle} ${textSize}px ${TV_THEME_FONT}`
    return {
      source: box,
      fillColor: colorFromRgba(box.bgcolor),
      borderColor: colorFromRgba(box.border_color),
      borderWidth: Math.max(box.border_width ?? 1, 0),
      borderStyle: resolveLineStyleCode(box.border_style),
      xloc: resolveXloc(box.xloc),
      extend: box.extend ?? 0,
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
    }
  })

export const preparePanePolylines = (polylines: PolylineObject[]): PreparedPolyline[] =>
  polylines.map((poly) => ({
    source: poly,
    lineColor: colorFromRgba(poly.line_color) ?? TV_THEME.textStrong,
    lineWidth: Math.max(poly.line_width ?? 1, 1),
    lineStyle: resolveLineStyleCode(poly.line_style),
    fillColor: colorFromRgba(poly.fill_color),
    closed: poly.closed,
    xloc: resolveXloc(poly.xloc),
  }))

export const preparePaneLineFills = (linefills: LineFillObject[]): PreparedLineFill[] =>
  linefills.map((fill) => ({
    source: fill,
    color: colorFromRgba(fill.color) ?? TV_THEME.textStrong,
  }))
