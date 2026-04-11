import { LineStyle, LineType } from 'lightweight-charts'
import type { PlotStyle, PlotType } from '../../lib/api'

export type PlotMarkerShape = 'cross' | 'circle' | 'diamond'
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

export const markerShapeForPlot = (plotType: PlotType): PlotMarkerShape | null => {
  switch (plotType) {
    case 'Cross':
      return 'cross'
    case 'Circle':
      return 'circle'
    case 'SteplineWithDiamonds':
      return 'diamond'
    default:
      return null
  }
}

export const lineVisibleForPlot = (plotType: PlotType): boolean =>
  plotType !== 'Cross' && plotType !== 'Circle'
