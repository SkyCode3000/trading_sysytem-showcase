import type {
  BarDelta,
  BarPlot,
  CandleDelta,
  CandlePlot,
  IndexedValue,
  ObjectDelta,
} from '../lib/api'

export const applyIndexedValues = <T>(values: (T | null)[], updates: IndexedValue<T>[]) => {
  if (updates.length === 0) return values
  let next = values
  let changed = false
  updates.forEach((update) => {
    const index = update.index
    if (index < 0) return
    const nextValue = update.value ?? null
    const needsResize = next.length <= index
    const currentValue = needsResize ? null : (next[index] ?? null)
    if (!needsResize && currentValue === nextValue) return
    if (!changed) {
      next = values.slice()
      changed = true
    }
    if (next.length <= index) {
      const previousLength = next.length
      next.length = index + 1
      for (let i = previousLength; i < next.length; i += 1) {
        if (next[i] === undefined) next[i] = null
      }
    }
    next[index] = nextValue
  })
  return changed ? next : values
}

export const applyIndexedNumbers = (values: number[], updates: IndexedValue<number>[]) => {
  if (updates.length === 0) return values
  let next = values
  let changed = false
  updates.forEach((update) => {
    const index = update.index
    const value = update.value
    if (index < 0 || value === null || value === undefined) return
    const needsResize = next.length <= index
    if (!needsResize && next[index] === value) return
    if (!changed) {
      next = values.slice()
      changed = true
    }
    if (next.length <= index) {
      next.length = index + 1
    }
    next[index] = value
  })
  return changed ? next : values
}

export const snapshotArray = <T>(value: T[] | null | undefined, fallback: T[]): T[] =>
  Array.isArray(value) ? value : fallback

export const snapshotRecord = <T>(
  value: Record<string, T> | null | undefined,
  fallback: Record<string, T>,
): Record<string, T> => (value && typeof value === 'object' ? value : fallback)

export const applyObjectDelta = <T extends { id: number }>(
  existing: T[],
  delta: ObjectDelta<T>,
): T[] => {
  if (delta.added.length === 0 && delta.updated.length === 0 && delta.removed.length === 0) {
    return existing
  }
  const map = new Map<number, T>()
  existing.forEach((item) => map.set(item.id, item))
  let changed = false
  delta.added.forEach((item) => {
    if (map.get(item.id) !== item) {
      map.set(item.id, item)
      changed = true
    }
  })
  delta.updated.forEach((item) => {
    if (map.get(item.id) !== item) {
      map.set(item.id, item)
      changed = true
    }
  })
  delta.removed.forEach((id) => {
    if (map.delete(id)) changed = true
  })
  return changed ? Array.from(map.values()) : existing
}

export const applyCandleDeltas = (plots: CandlePlot[], deltas: CandleDelta[]): CandlePlot[] => {
  if (deltas.length === 0) return plots
  const map = new Map<string, CandlePlot>()
  plots.forEach((plot) => map.set(plot.id, plot))
  deltas.forEach((delta) => {
    const existingPlot = map.get(delta.id)
    const plot = existingPlot
      ? { ...existingPlot }
      : {
          id: delta.id,
          title: delta.id,
          open: [],
          high: [],
          low: [],
          close: [],
          color: [],
          wickcolor: [],
          bordercolor: [],
        }
    const index = delta.index
    plot.open = applyIndexedValues(plot.open, [{ index, value: delta.open ?? null }])
    plot.high = applyIndexedValues(plot.high, [{ index, value: delta.high ?? null }])
    plot.low = applyIndexedValues(plot.low, [{ index, value: delta.low ?? null }])
    plot.close = applyIndexedValues(plot.close, [{ index, value: delta.close ?? null }])
    plot.color = applyIndexedValues(plot.color, [{ index, value: delta.color ?? null }])
    plot.wickcolor = applyIndexedValues(plot.wickcolor, [{ index, value: delta.wickcolor ?? null }])
    plot.bordercolor = applyIndexedValues(plot.bordercolor, [
      { index, value: delta.bordercolor ?? null },
    ])
    map.set(plot.id, plot)
  })
  return Array.from(map.values())
}

export const applyBarDeltas = (plots: BarPlot[], deltas: BarDelta[]): BarPlot[] => {
  if (deltas.length === 0) return plots
  const map = new Map<string, BarPlot>()
  plots.forEach((plot) => map.set(plot.id, plot))
  deltas.forEach((delta) => {
    const existingPlot = map.get(delta.id)
    const plot = existingPlot
      ? { ...existingPlot }
      : {
          id: delta.id,
          title: delta.id,
          open: [],
          high: [],
          low: [],
          close: [],
          color: [],
        }
    const index = delta.index
    plot.open = applyIndexedValues(plot.open, [{ index, value: delta.open ?? null }])
    plot.high = applyIndexedValues(plot.high, [{ index, value: delta.high ?? null }])
    plot.low = applyIndexedValues(plot.low, [{ index, value: delta.low ?? null }])
    plot.close = applyIndexedValues(plot.close, [{ index, value: delta.close ?? null }])
    plot.color = applyIndexedValues(plot.color, [{ index, value: delta.color ?? null }])
    map.set(plot.id, plot)
  })
  return Array.from(map.values())
}
