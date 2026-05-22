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
  objectLabelStyleFromCode,
  resolveArrowStyle,
  resolveLineStyleCode,
  resolveXloc,
  resolveYloc,
  sizeToPx,
  textAlignFromCode,
  textFontFamily,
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
import type { ObjectLabelStyle } from './helpers'

export type MeasureObjectText = (
  font: string,
  text: string,
) => { width: number; height: number }

export const preparePaneBgcolors = (bgcolors: (number | null)[]) =>
  bgcolors.map((color) =>
    color === null || color === undefined ? null : (colorFromRgba(color) ?? TV_THEME.surface),
  )

const splitObjectText = (text: string): string[] =>
  text
    .split(/\r?\n/)
    .map((line) => line.trimEnd())
    .filter((line) => line.length > 0)

const pointerForLabelStyle = (
  style: ObjectLabelStyle,
): 'up' | 'down' | 'left' | 'right' | null => {
  switch (style) {
    case 'labelUp':
      return 'up'
    case 'labelDown':
      return 'down'
    case 'labelLeft':
    case 'labelLowerLeft':
    case 'labelUpperLeft':
      return 'left'
    case 'labelRight':
    case 'labelLowerRight':
    case 'labelUpperRight':
      return 'right'
    default:
      return null
  }
}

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
    const font = `${fontStyle} ${fontSize}px ${textFontFamily(label.text_font_family, TV_THEME_FONT)}`
    const text = label.text ?? ''
    const lines = splitObjectText(text)
    const lineHeight = Math.max(fontSize + 2, Math.round(fontSize * 1.2))
    const measuredLines = lines.length > 0 ? lines.map((line) => measureText(font, line)) : []
    const textWidth = measuredLines.reduce((width, line) => Math.max(width, line.width), 0)
    const textHeight = lines.length > 0 ? lines.length * lineHeight : fontSize
    const style = objectLabelStyleFromCode(label.style)
    const minSize = Math.max(fontSize + 2, 10)
    return {
      source: label,
      text,
      lines,
      bgColor: colorFromRgba(label.color) ?? TV_THEME.up,
      textColor: colorFromRgba(label.textcolor) ?? TV_THEME.textStrong,
      font,
      fontSize,
      lineHeight,
      align: textAlignFromCode(label.textalign),
      style,
      pointer: pointerForLabelStyle(style),
      paddingX: 6,
      paddingY: 4,
      width: Math.max(minSize, textWidth + 12),
      height: Math.max(minSize, textHeight + 8),
      xloc: resolveXloc(label.xloc),
      yloc: resolveYloc(label.yloc),
    }
  })

export const preparePaneBoxes = (boxes: BoxObject[]): PreparedBox[] =>
  boxes.map((box) => {
    const textSize = sizeToPx(box.text_size)
    const textStyle = textFormatStyle(box.text_formatting)
    const font = `${textStyle} ${textSize}px ${textFontFamily(box.text_font_family, TV_THEME_FONT)}`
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
            wrap: box.text_wrap === 0,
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
    curved: poly.curved,
    xloc: resolveXloc(poly.xloc),
  }))

export const preparePaneLineFills = (linefills: LineFillObject[]): PreparedLineFill[] =>
  linefills.map((fill) => ({
    source: fill,
    color: colorFromRgba(fill.color) ?? TV_THEME.textStrong,
  }))
