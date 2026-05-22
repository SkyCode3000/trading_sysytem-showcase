import { LineStyle, LineType } from 'lightweight-charts'
import type { PlotStyle, PlotType } from '../../lib/api'

export type PlotMarkerShape =
  | 'arrowDown'
  | 'arrowUp'
  | 'cross'
  | 'circle'
  | 'char'
  | 'flag'
  | 'labelDown'
  | 'labelUp'
  | 'diamond'
  | 'square'
  | 'triangleUp'
  | 'triangleDown'
  | 'xCross'
export type PlotSeriesTypeOverride =
  | 'line'
  | 'line_breaks'
  | 'step_line'
  | 'step_line_breaks'
  | 'step_line_diamonds'
  | 'histogram'
  | 'cross'
  | 'area'
  | 'area_breaks'
  | 'columns'
  | 'circles'

export const plotTypeFromSeriesType = (
  seriesType?: PlotSeriesTypeOverride | null
): PlotType | null => {
  switch (seriesType) {
    case 'line':
      return 'Line'
    case 'line_breaks':
      return 'LineBr'
    case 'step_line':
      return 'Stepline'
    case 'step_line_breaks':
      return 'SteplineBr'
    case 'step_line_diamonds':
      return 'SteplineWithDiamonds'
    case 'histogram':
      return 'Histogram'
    case 'cross':
      return 'Cross'
    case 'area':
      return 'Area'
    case 'area_breaks':
      return 'AreaBr'
    case 'columns':
      return 'Columns'
    case 'circles':
      return 'Circle'
    default:
      return null
  }
}

export const seriesTypeFromPlotType = (plotType: PlotType): PlotSeriesTypeOverride => {
  switch (plotType) {
    case 'Line':
      return 'line'
    case 'LineBr':
      return 'line_breaks'
    case 'Stepline':
      return 'step_line'
    case 'SteplineBr':
      return 'step_line_breaks'
    case 'SteplineWithDiamonds':
      return 'step_line_diamonds'
    case 'Histogram':
      return 'histogram'
    case 'Cross':
      return 'cross'
    case 'Area':
      return 'area'
    case 'AreaBr':
      return 'area_breaks'
    case 'Columns':
      return 'columns'
    case 'Circle':
      return 'circles'
    default:
      return 'line'
  }
}

export const resolvePlotTypeOverride = (
  plotType: PlotType,
  seriesType?: PlotSeriesTypeOverride | null
): PlotType => plotTypeFromSeriesType(seriesType) ?? plotType

export const lineStyleFromPlotStyle = (
  style: PlotStyle
): 'solid' | 'dashed' | 'dotted' => {
  switch (style) {
    case 'Dashed':
      return 'dashed'
    case 'Dotted':
      return 'dotted'
    default:
      return 'solid'
  }
}

export const plotStyleFromLineStyle = (
  lineStyle: 'solid' | 'dashed' | 'dotted' | undefined,
  fallback: PlotStyle
): PlotStyle => {
  switch (lineStyle) {
    case 'dashed':
      return 'Dashed'
    case 'dotted':
      return 'Dotted'
    case 'solid':
      return 'Solid'
    default:
      return fallback
  }
}

export const resolveLineStyle = (style: PlotStyle): LineStyle => {
  switch (style) {
    case 'Dotted':
      return LineStyle.Dotted
    case 'Dashed':
      return LineStyle.Dashed
    default:
      return LineStyle.Solid
  }
}

export const resolveLineType = (plotType: PlotType): LineType => {
  switch (plotType) {
    case 'Stepline':
    case 'SteplineWithDiamonds':
    case 'SteplineBr':
      return LineType.WithSteps
    default:
      return LineType.Simple
  }
}

export const isHistogramPlot = (plotType: PlotType): boolean =>
  plotType === 'Histogram' || plotType === 'Columns'

export const isAreaPlot = (plotType: PlotType): boolean =>
  plotType === 'Area' || plotType === 'AreaBr'

export const plotCharTextForShape = (shape?: string | null): string | null => {
  if (!shape || shape === 'plot_arrow' || shape.startsWith('shape_')) return null
  return Array.from(shape.trim())[0] ?? null
}

export const markerShapeForPlot = (
  plotType: PlotType,
  shape?: string | null
): PlotMarkerShape | null => {
  switch (plotType) {
    case 'Cross':
      return 'cross'
    case 'Circle':
      if (shape !== null && shape !== undefined && shape.trim() === '') {
        return null
      }
      if (plotCharTextForShape(shape)) {
        return 'char'
      }
      switch (shape) {
        case 'plot_arrow':
          return 'arrowUp'
        case 'shape_triangle_up':
          return 'triangleUp'
        case 'shape_label_up':
          return 'labelUp'
        case 'shape_arrow_up':
          return 'arrowUp'
        case 'shape_triangle_down':
          return 'triangleDown'
        case 'shape_label_down':
          return 'labelDown'
        case 'shape_arrow_down':
          return 'arrowDown'
        case 'shape_flag':
          return 'flag'
        case 'shape_square':
          return 'square'
        case 'shape_diamond':
          return 'diamond'
        case 'shape_cross':
          return 'cross'
        case 'shape_xcross':
          return 'xCross'
        default:
          break
      }
      return 'circle'
    case 'SteplineWithDiamonds':
      return 'diamond'
    default:
      return null
  }
}

export const markerSizeForPlot = (
  size?: string | null,
  lineWidth: number = 1
): number => {
  switch (size) {
    case 'tiny':
      return 6
    case 'small':
      return 6
    case 'large':
      return 16
    case 'huge':
      return 22
    case 'normal':
    case 'auto':
      return 12
    case null:
    case undefined:
      return Math.max(4, Math.round(lineWidth * 2 + 2))
    default:
      return Math.max(6, Math.round(lineWidth * 2 + 6))
  }
}

export const lineVisibleForPlot = (
  plotType: PlotType,
  join?: boolean | null
): boolean => {
  if (plotType === 'Cross' || plotType === 'Circle') return Boolean(join)
  return true
}
