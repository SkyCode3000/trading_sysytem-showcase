import { DEFAULT_PLOT_COLOR } from '../../lib/colorPalette'

export const SERIES_TYPES = [
  { id: 'line', label: 'Line' },
  { id: 'line_breaks', label: 'Line with breaks' },
  { id: 'step_line', label: 'Step line' },
  { id: 'step_line_breaks', label: 'Step line with breaks' },
  { id: 'step_line_diamonds', label: 'Step line with diamonds' },
  { id: 'histogram', label: 'Histogram' },
  { id: 'cross', label: 'Cross' },
  { id: 'area', label: 'Area' },
  { id: 'area_breaks', label: 'Area with breaks' },
  { id: 'columns', label: 'Columns' },
  { id: 'circles', label: 'Circles' },
] as const

export type StyleSeriesType = typeof SERIES_TYPES[number]['id']

export const LINE_STYLES = [
  { id: 'solid', label: 'Solid' },
  { id: 'dashed', label: 'Dashed' },
  { id: 'dotted', label: 'Dotted' },
] as const

export const resolvePlotColor = (plotColor?: number | null) => {
  if (plotColor === undefined || plotColor === null) return DEFAULT_PLOT_COLOR
  return `#${(plotColor >>> 0).toString(16).padStart(6, '0')}`
}

export const hexToRgba = (hex: string, opacity: number) => {
  const normalized = hex.replace('#', '')
  if (normalized.length !== 6) return hex
  const r = parseInt(normalized.slice(0, 2), 16)
  const g = parseInt(normalized.slice(2, 4), 16)
  const b = parseInt(normalized.slice(4, 6), 16)
  const alpha = Math.max(0, Math.min(100, opacity)) / 100
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}

export const linePreviewStyle = (color: string, lineStyle: string) => {
  if (lineStyle === 'dashed') {
    return {
      backgroundImage: `repeating-linear-gradient(90deg, ${color} 0 6px, transparent 6px 10px)`,
    }
  }
  if (lineStyle === 'dotted') {
    return {
      backgroundImage: `repeating-linear-gradient(90deg, ${color} 0 2px, transparent 2px 6px)`,
    }
  }
  return { backgroundColor: color }
}
