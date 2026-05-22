import type {
  BarDelta,
  BarPlot,
  CandleDelta,
  CandlePlot,
  IndexedValue,
  MetricsResponse,
  ObjectDelta,
} from '../lib/api'
import type { BacktestResult, OhlcvBar } from './appStore.types'
export { mapStrategyTrades } from './strategyTradeMapper'

export const mapMetrics = (
  metrics: MetricsResponse | null | undefined
): BacktestResult['metrics'] => {
  if (!metrics) return null
  return {
    netProfit: metrics.net_profit || 0,
    netProfitPercent: metrics.net_profit_percent || 0,
    grossProfit: metrics.gross_profit || 0,
    grossLoss: metrics.gross_loss || 0,
    totalTrades: metrics.total_trades || 0,
    winningTrades: metrics.winning_trades || 0,
    losingTrades: metrics.losing_trades || 0,
    winRate: metrics.win_rate || 0,
    profitFactor: metrics.profit_factor || 0,
    maxDrawdown: metrics.max_drawdown || 0,
    maxDrawdownPercent: metrics.max_drawdown_percent || 0,
    sharpeRatio: metrics.sharpe_ratio || 0,
  }
}

export const mergeBars = (existing: OhlcvBar[], incoming: OhlcvBar[]): OhlcvBar[] => {
  if (incoming.length === 0) return existing.slice()
  const map = new Map<number, OhlcvBar>()
  existing.forEach((bar) => map.set(bar.time, bar))
  incoming.forEach((bar) => map.set(bar.time, bar))
  return Array.from(map.values()).sort((a, b) => a.time - b.time)
}

const findBarIndexByTime = (bars: OhlcvBar[], time: number) => {
  if (!bars.length || !Number.isFinite(time)) return null
  let lo = 0
  let hi = bars.length - 1
  if (time <= bars[0].time) return time === bars[0].time ? 0 : null
  if (time >= bars[hi].time) return time === bars[hi].time ? hi : null
  while (lo <= hi) {
    const mid = Math.floor((lo + hi) / 2)
    const midTime = bars[mid].time
    if (midTime === time) return mid
    if (midTime < time) {
      lo = mid + 1
    } else {
      hi = mid - 1
    }
  }
  return null
}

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
  fallback: Record<string, T>
): Record<string, T> => (value && typeof value === 'object' ? value : fallback)

export const applyObjectDelta = <T extends { id: number }>(
  existing: T[],
  delta: ObjectDelta<T>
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
    const plot = map.get(delta.id) ?? {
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
    const plot = map.get(delta.id) ?? {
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

export const applyBarsUpdate = (
  bars: OhlcvBar[],
  update: { bar: OhlcvBar; confirmedBar?: OhlcvBar | null }
): OhlcvBar[] => {
  if (!update.confirmedBar) {
    if (bars.length === 0) {
      return [update.bar]
    }
    const last = bars[bars.length - 1]
    if (last.time === update.bar.time) {
      const next = bars.slice()
      next[next.length - 1] = update.bar
      return next
    }
    if (update.bar.time > last.time) {
      return [...bars, update.bar]
    }
    const index = findBarIndexByTime(bars, update.bar.time)
    if (index === null) {
      return bars
    }
    const next = bars.slice()
    next[index] = update.bar
    return next
  }

  const next = bars.slice()
  const upsert = (bar: OhlcvBar) => {
    if (next.length === 0) {
      next.push(bar)
      return
    }
    const last = next[next.length - 1]
    if (last.time === bar.time) {
      next[next.length - 1] = bar
      return
    }
    if (bar.time > last.time) {
      next.push(bar)
      return
    }
    const index = findBarIndexByTime(next, bar.time)
    if (index !== null) {
      next[index] = bar
    }
  }

  upsert(update.confirmedBar)
  upsert(update.bar)
  return next
}
