import type { OhlcvBar } from './appStore'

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

export const applyBarsUpdate = (
  bars: OhlcvBar[],
  update: { bar: OhlcvBar; confirmedBar?: OhlcvBar | null },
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
