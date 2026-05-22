import type { LineStyle, LineWidth, UTCTimestamp } from 'lightweight-charts'

const LINE_STYLE_SOLID = 0 as LineStyle
const LINE_STYLE_DOTTED = 1 as LineStyle
const LINE_STYLE_DASHED = 2 as LineStyle

export const toTimestamp = (timeMs: number): UTCTimestamp =>
  Math.floor(timeMs / 1000) as UTCTimestamp

export const colorFromRgba = (value?: number | null, alphaOverride?: number): string | undefined => {
  if (value === null || value === undefined) return undefined
  const r = (value >>> 24) & 0xff
  const g = (value >>> 16) & 0xff
  const b = (value >>> 8) & 0xff
  const a = alphaOverride ?? (value & 0xff) / 255
  const clamped = Math.min(Math.max(a, 0), 1)
  return `rgba(${r}, ${g}, ${b}, ${clamped})`
}

export const withAlpha = (color: string, alpha: number): string => {
  const clamped = Math.min(Math.max(alpha, 0), 1)
  const trimmed = color.trim()
  if (trimmed.startsWith('#')) {
    const hex = trimmed.slice(1)
    if (hex.length === 6 || hex.length === 8) {
      const r = Number.parseInt(hex.slice(0, 2), 16)
      const g = Number.parseInt(hex.slice(2, 4), 16)
      const b = Number.parseInt(hex.slice(4, 6), 16)
      const existingAlpha =
        hex.length === 8 ? Number.parseInt(hex.slice(6, 8), 16) / 255 : 1
      if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) {
        return `rgba(${r}, ${g}, ${b}, ${existingAlpha * clamped})`
      }
    }
    return trimmed
  }
  const match = trimmed.match(/^rgba?\(([^)]+)\)$/i)
  if (!match) return trimmed
  const parts = match[1].split(',').map((part) => Number(part.trim()))
  if (parts.length < 3 || parts.some((value) => !Number.isFinite(value))) return trimmed
  const existingAlpha = parts.length >= 4 ? Math.min(Math.max(parts[3], 0), 1) : 1
  return `rgba(${parts[0]}, ${parts[1]}, ${parts[2]}, ${existingAlpha * clamped})`
}

export const toLineWidth = (width: number): LineWidth => {
  const rounded = Math.round(width)
  if (rounded <= 1) return 1
  if (rounded === 2) return 2
  if (rounded === 3) return 3
  return 4
}

export const normalizeOffsetToBars = (
  offset: number | null | undefined,
  barSpacing: number
): number => {
  if (offset === null || offset === undefined || !Number.isFinite(offset)) return 0
  if (barSpacing > 0 && offset > barSpacing * 2) return offset / barSpacing
  return offset
}

export const normalizeScaleMargins = (
  margins?: { top: number; bottom: number } | null
): { top: number; bottom: number } | undefined => {
  if (!margins) return undefined
  const top = Number(margins.top)
  const bottom = Number(margins.bottom)
  if (!Number.isFinite(top) || !Number.isFinite(bottom)) return undefined
  const clampedTop = Math.min(Math.max(top, 0), 0.95)
  const clampedBottom = Math.min(Math.max(bottom, 0), 0.95)
  if (clampedTop + clampedBottom >= 1) return undefined
  return { top: clampedTop, bottom: clampedBottom }
}

const NA_I64_THRESHOLD = -9e18
const NA_F64_THRESHOLD = -1e308

export const isNaI64 = (value?: number | null): boolean =>
  value === null || value === undefined || value <= NA_I64_THRESHOLD

export const isNaF64 = (value?: number | null): boolean =>
  value === null || value === undefined || !Number.isFinite(value) || value <= NA_F64_THRESHOLD

export const resolveXloc = (xloc?: string | null) =>
  xloc === 'bar_time' ? 'bar_time' : 'bar_index'

export const resolveYloc = (yloc?: string | null) =>
  yloc === 'abovebar' || yloc === 'belowbar' ? yloc : 'price'

export const sizeToPx = (size?: number | null): number => {
  switch (size) {
    case 0:
      return 9
    case 1:
      return 11
    case 2:
      return 12
    case 3:
      return 14
    case 4:
      return 18
    case 5:
      return 12
    default:
      return 12
  }
}

export const textAlignFromCode = (align?: number | null): CanvasTextAlign => {
  switch (align) {
    case 0:
      return 'left'
    case 2:
      return 'right'
    default:
      return 'center'
  }
}

export const textValignFromCode = (align?: number | null): CanvasTextBaseline => {
  switch (align) {
    case 0:
      return 'top'
    case 2:
      return 'bottom'
    default:
      return 'middle'
  }
}

export const textFormatStyle = (format?: number | null): string => {
  switch (format) {
    case 0:
      return 'bold'
    case 1:
      return 'italic'
    default:
      return 'normal'
  }
}

export const textFontFamily = (family: number | null | undefined, defaultFont: string): string =>
  family === 1 ? "Consolas, 'Courier New', monospace" : defaultFont

export const resolveLineStyleCode = (style?: number | null): LineStyle => {
  switch (style) {
    case 3:
      return LINE_STYLE_DASHED
    case 4:
      return LINE_STYLE_DOTTED
    default:
      return LINE_STYLE_SOLID
  }
}

export const resolveArrowStyle = (style?: number | null) => ({
  start: style === 1 || style === 0,
  end: style === 2 || style === 0,
})

export const resolveLabelPointer = (
  style?: number | null
): 'up' | 'down' | 'left' | 'right' | null => {
  switch (style) {
    case 3:
    case 7:
    case 9:
      return 'up'
    case 4:
    case 8:
    case 10:
      return 'down'
    case 11:
    case 13:
    case 15:
      return 'left'
    case 12:
    case 14:
    case 16:
      return 'right'
    default:
      return null
  }
}

export type ObjectLabelStyle =
  | 'none'
  | 'xCross'
  | 'cross'
  | 'triangleUp'
  | 'triangleDown'
  | 'flag'
  | 'circle'
  | 'arrowUp'
  | 'arrowDown'
  | 'labelUp'
  | 'labelDown'
  | 'labelLeft'
  | 'labelRight'
  | 'labelLowerLeft'
  | 'labelLowerRight'
  | 'labelUpperLeft'
  | 'labelUpperRight'
  | 'labelCenter'
  | 'square'
  | 'diamond'
  | 'textOutline'

export const objectLabelStyleFromCode = (style?: number | null): ObjectLabelStyle => {
  switch (style) {
    case 0:
      return 'none'
    case 1:
      return 'xCross'
    case 2:
      return 'cross'
    case 3:
      return 'triangleUp'
    case 4:
      return 'triangleDown'
    case 5:
      return 'flag'
    case 6:
      return 'circle'
    case 7:
      return 'arrowUp'
    case 8:
      return 'arrowDown'
    case 9:
      return 'labelUp'
    case 10:
      return 'labelDown'
    case 11:
      return 'labelLeft'
    case 12:
      return 'labelRight'
    case 13:
      return 'labelLowerLeft'
    case 14:
      return 'labelLowerRight'
    case 15:
      return 'labelUpperLeft'
    case 16:
      return 'labelUpperRight'
    case 17:
      return 'labelCenter'
    case 18:
      return 'square'
    case 19:
      return 'diamond'
    case 20:
      return 'textOutline'
    default:
      return 'labelDown'
  }
}

export const clampShowLast = <T>(values: T[], showLast?: number | null) => {
  if (showLast === null || showLast === undefined) return { start: 0, end: values.length }
  if (showLast <= 0) return { start: values.length, end: values.length }
  const start = Math.max(values.length - showLast, 0)
  return { start, end: values.length }
}
