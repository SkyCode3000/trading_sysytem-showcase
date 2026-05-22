import type { PerformanceSummary } from './api'

const EMPTY_LIST: never[] = []
const EMPTY_MAP = Object.freeze({}) as Record<string, never>

export const mergeInputValues = (
  currentValues: Record<string, unknown>,
  defaults: Record<string, unknown>,
) => {
  if (!Object.keys(defaults).length) {
    const currentKeys = Object.keys(currentValues)
    if (currentKeys.length > 0) {
      return currentKeys.reduce<Record<string, unknown>>(
        (acc, key) => ({ ...acc, [key]: currentValues[key] }),
        {},
      )
    }
    return {}
  }
  if (!Object.keys(currentValues).length) {
    return defaults
  }
  const merged = Object.entries(defaults).reduce<Record<string, unknown>>(
    (acc, [id, defaultValue]) => {
      const value = Object.prototype.hasOwnProperty.call(currentValues, id)
        ? currentValues[id]
        : defaultValue
      return { ...acc, [id]: value }
    },
    {},
  )
  return merged
}

export const normalizeArray = <T>(value?: T[], previous?: T[]): T[] => {
  if (Array.isArray(value)) return value
  if (previous && previous.length === 0) return previous
  return EMPTY_LIST as T[]
}

export const normalizeRecord = <T>(
  value?: Record<string, T>,
  previous?: Record<string, T>,
): Record<string, T> => {
  if (value && typeof value === 'object') return value
  if (previous && Object.keys(previous).length === 0) return previous
  return EMPTY_MAP as Record<string, T>
}

export const samePlotDefinitions = (
  prev: Array<{
    id: string
    plot_type?: string
    linewidth?: number
    style?: string
    trackprice?: boolean
    histbase?: number | null
    offset?: number
    show_last?: number | null
    format?: string | null
    precision?: number | null
    join?: boolean | null
    editable?: boolean | null
    force_overlay?: boolean | null
    color?: number | null
    display?: number | null
    style_code?: number | null
    location?: number | null
    shape?: string | null
    size?: string | null
    text?: string | null
    textcolor?: number | null
    minheight?: number | null
    maxheight?: number | null
    title?: string | null
  }>,
  next: typeof prev,
) =>
  prev.length === next.length &&
  prev.every((item, index) => {
    const other = next[index]
    return (
      item.id === other.id &&
      item.plot_type === other.plot_type &&
      item.linewidth === other.linewidth &&
      item.style === other.style &&
      (item.title ?? null) === (other.title ?? null) &&
      item.trackprice === other.trackprice &&
      (item.histbase ?? null) === (other.histbase ?? null) &&
      item.offset === other.offset &&
      (item.show_last ?? null) === (other.show_last ?? null) &&
      (item.format ?? null) === (other.format ?? null) &&
      (item.precision ?? null) === (other.precision ?? null) &&
      (item.join ?? null) === (other.join ?? null) &&
      (item.editable ?? null) === (other.editable ?? null) &&
      (item.force_overlay ?? null) === (other.force_overlay ?? null) &&
      (item.color ?? null) === (other.color ?? null) &&
      (item.display ?? null) === (other.display ?? null) &&
      (item.style_code ?? null) === (other.style_code ?? null) &&
      (item.location ?? null) === (other.location ?? null) &&
      (item.shape ?? null) === (other.shape ?? null) &&
      (item.size ?? null) === (other.size ?? null) &&
      (item.text ?? null) === (other.text ?? null) &&
      (item.textcolor ?? null) === (other.textcolor ?? null) &&
      (item.minheight ?? null) === (other.minheight ?? null) &&
      (item.maxheight ?? null) === (other.maxheight ?? null)
    )
  })

export const sameFills = (
  prev: Array<{
    plot1_id: string
    plot2_id: string
    color: number
    colors?: (number | null)[] | null
    top_values?: (number | null)[] | null
    bottom_values?: (number | null)[] | null
    top_colors?: (number | null)[] | null
    bottom_colors?: (number | null)[] | null
    title?: string | null
    show_last?: number | null
    fillgaps?: boolean | null
    display?: number | null
  }>,
  next: typeof prev,
) =>
  prev.length === next.length &&
  prev.every((item, index) => {
    const other = next[index]
    return (
      item.plot1_id === other.plot1_id &&
      item.plot2_id === other.plot2_id &&
      item.color === other.color &&
      item.colors === other.colors &&
      item.top_values === other.top_values &&
      item.bottom_values === other.bottom_values &&
      item.top_colors === other.top_colors &&
      item.bottom_colors === other.bottom_colors &&
      (item.title ?? null) === (other.title ?? null) &&
      (item.show_last ?? null) === (other.show_last ?? null) &&
      (item.fillgaps ?? null) === (other.fillgaps ?? null) &&
      (item.display ?? null) === (other.display ?? null)
    )
  })

const sameNullableNumberArray = (
  prev: Array<number | null> | undefined,
  next: Array<number | null> | undefined,
): boolean => {
  if (prev === next) return true
  if (!prev || !next || prev.length !== next.length) return false
  return prev.every((value, index) => value === next[index])
}

export const sameBarPlots = (
  prev: Array<{
    id: string
    title?: string
    show_last?: number | null
    display?: number | null
    force_overlay?: boolean | null
    format?: string | null
    precision?: number | null
    open: Array<number | null>
    high: Array<number | null>
    low: Array<number | null>
    close: Array<number | null>
    color: Array<number | null>
  }>,
  next: typeof prev,
) =>
  prev.length === next.length &&
  prev.every((item, index) => {
    const other = next[index]
    return (
      item.id === other.id &&
      (item.title ?? null) === (other.title ?? null) &&
      (item.show_last ?? null) === (other.show_last ?? null) &&
      (item.display ?? null) === (other.display ?? null) &&
      (item.force_overlay ?? null) === (other.force_overlay ?? null) &&
      (item.format ?? null) === (other.format ?? null) &&
      (item.precision ?? null) === (other.precision ?? null) &&
      sameNullableNumberArray(item.open, other.open) &&
      sameNullableNumberArray(item.high, other.high) &&
      sameNullableNumberArray(item.low, other.low) &&
      sameNullableNumberArray(item.close, other.close) &&
      sameNullableNumberArray(item.color, other.color)
    )
  })

export const sameCandlePlots = (
  prev: Array<{
    id: string
    title?: string
    show_last?: number | null
    display?: number | null
    force_overlay?: boolean | null
    format?: string | null
    precision?: number | null
    open: Array<number | null>
    high: Array<number | null>
    low: Array<number | null>
    close: Array<number | null>
    color: Array<number | null>
    wickcolor: Array<number | null>
    bordercolor: Array<number | null>
  }>,
  next: typeof prev,
) =>
  prev.length === next.length &&
  prev.every((item, index) => {
    const other = next[index]
    return (
      item.id === other.id &&
      (item.title ?? null) === (other.title ?? null) &&
      (item.show_last ?? null) === (other.show_last ?? null) &&
      (item.display ?? null) === (other.display ?? null) &&
      (item.force_overlay ?? null) === (other.force_overlay ?? null) &&
      (item.format ?? null) === (other.format ?? null) &&
      (item.precision ?? null) === (other.precision ?? null) &&
      sameNullableNumberArray(item.open, other.open) &&
      sameNullableNumberArray(item.high, other.high) &&
      sameNullableNumberArray(item.low, other.low) &&
      sameNullableNumberArray(item.close, other.close) &&
      sameNullableNumberArray(item.color, other.color) &&
      sameNullableNumberArray(item.wickcolor, other.wickcolor) &&
      sameNullableNumberArray(item.bordercolor, other.bordercolor)
    )
  })

export const samePrimitiveArray = <T extends string | number | boolean>(
  prev: T[],
  next: T[],
) =>
  prev.length === next.length &&
  prev.every((item, index) => item === next[index])

export const sameSerializedArray = <T>(prev: T[], next: T[]) =>
  prev.length === next.length &&
  prev.every((item, index) => JSON.stringify(item) === JSON.stringify(next[index]))

export const mergePerformance = (
  current?: PerformanceSummary,
  incoming?: PerformanceSummary,
): PerformanceSummary | undefined => {
  if (!current && !incoming) return current
  return {
    compile: incoming?.compile ?? current?.compile,
    runtime: incoming?.runtime ?? current?.runtime,
  }
}
