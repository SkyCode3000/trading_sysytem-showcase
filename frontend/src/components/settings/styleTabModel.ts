import { DEFAULT_PLOT_COLOR } from '../../lib/colorPalette'
import type { TranslationKey } from '../../i18n'

export const SERIES_TYPES = [
  { id: 'line', labelKey: 'settings.style.series.line' },
  { id: 'line_breaks', labelKey: 'settings.style.series.lineBreaks' },
  { id: 'step_line', labelKey: 'settings.style.series.stepLine' },
  { id: 'step_line_breaks', labelKey: 'settings.style.series.stepLineBreaks' },
  { id: 'step_line_diamonds', labelKey: 'settings.style.series.stepLineDiamonds' },
  { id: 'histogram', labelKey: 'settings.style.series.histogram' },
  { id: 'cross', labelKey: 'settings.style.series.cross' },
  { id: 'area', labelKey: 'settings.style.series.area' },
  { id: 'area_breaks', labelKey: 'settings.style.series.areaBreaks' },
  { id: 'columns', labelKey: 'settings.style.series.columns' },
  { id: 'circles', labelKey: 'settings.style.series.circles' },
] as const

export type StyleSeriesType = typeof SERIES_TYPES[number]['id']

export const LINE_STYLES = [
  { id: 'solid', labelKey: 'settings.style.line.solid' },
  { id: 'dashed', labelKey: 'settings.style.line.dashed' },
  { id: 'dotted', labelKey: 'settings.style.line.dotted' },
] as const satisfies readonly { id: string; labelKey: TranslationKey }[]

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
