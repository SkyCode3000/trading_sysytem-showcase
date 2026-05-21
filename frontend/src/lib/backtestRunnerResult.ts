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
  if (value && value.length > 0) return value
  if (previous && previous.length === 0) return previous
  return EMPTY_LIST as T[]
}

export const normalizeRecord = <T>(
  value?: Record<string, T>,
  previous?: Record<string, T>,
): Record<string, T> => {
  if (value && Object.keys(value).length > 0) return value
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
    precision?: number | null
    force_overlay?: boolean | null
    color?: number | null
    display?: number | null
    style_code?: number | null
    location?: number | null
    shape?: string | null
    size?: string | null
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
      item.trackprice === other.trackprice &&
      (item.histbase ?? null) === (other.histbase ?? null) &&
      item.offset === other.offset &&
      (item.show_last ?? null) === (other.show_last ?? null) &&
      (item.precision ?? null) === (other.precision ?? null) &&
      (item.force_overlay ?? null) === (other.force_overlay ?? null) &&
      (item.color ?? null) === (other.color ?? null) &&
      (item.display ?? null) === (other.display ?? null) &&
      (item.style_code ?? null) === (other.style_code ?? null) &&
      (item.location ?? null) === (other.location ?? null) &&
      (item.shape ?? null) === (other.shape ?? null) &&
      (item.size ?? null) === (other.size ?? null)
    )
  })

export const sameFills = (
  prev: Array<{
    plot1_id: string
    plot2_id: string
    color: number
    colors?: (number | null)[] | null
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
      (item.show_last ?? null) === (other.show_last ?? null) &&
      (item.fillgaps ?? null) === (other.fillgaps ?? null) &&
      (item.display ?? null) === (other.display ?? null)
    )
  })

export const sameObjectIds = (
  prev: Array<{ id: string | number }>,
  next: Array<{ id: string | number }>,
) =>
  prev.length === next.length &&
  prev.every((item, index) => item.id === next[index]?.id)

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
