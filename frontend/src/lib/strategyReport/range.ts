import type { ChartViewRange, OhlcvBar } from '../../store/appStore'
import { DAY_MS, clamp, normalizeTimeMs } from './math'
import type { ReportRange, ReportRangeKey } from './types'

const findFirstIndexAtOrAfter = (times: number[], target: number) => {
  let lo = 0
  let hi = times.length - 1
  let answer = times.length - 1
  while (lo <= hi) {
    const mid = Math.floor((lo + hi) / 2)
    if (times[mid] >= target) {
      answer = mid
      hi = mid - 1
    } else {
      lo = mid + 1
    }
  }
  return answer
}

const findLastIndexAtOrBefore = (times: number[], target: number) => {
  let lo = 0
  let hi = times.length - 1
  let answer = 0
  while (lo <= hi) {
    const mid = Math.floor((lo + hi) / 2)
    if (times[mid] <= target) {
      answer = mid
      lo = mid + 1
    } else {
      hi = mid - 1
    }
  }
  return answer
}

export const buildRange = (
  key: ReportRangeKey,
  bars: OhlcvBar[],
  chartViewRange: ChartViewRange | null,
  customRange?: { from: number; to: number } | null,
): ReportRange | null => {
  if (bars.length === 0) return null
  const normalizedBarTimes = bars.map((bar) => normalizeTimeMs(bar.time) ?? bar.time)
  const first = normalizedBarTimes[0]
  const last = normalizedBarTimes[normalizedBarTimes.length - 1]
  let from = first
  let to = last

  if (key === 'chart' && chartViewRange) {
    from = clamp(normalizeTimeMs(chartViewRange.from) ?? first, first, last)
    to = clamp(normalizeTimeMs(chartViewRange.to) ?? last, first, last)
  } else if (key === '7d') {
    from = Math.max(first, last - 7 * DAY_MS)
  } else if (key === '30d') {
    from = Math.max(first, last - 30 * DAY_MS)
  } else if (key === '90d') {
    from = Math.max(first, last - 90 * DAY_MS)
  } else if (key === '365d') {
    from = Math.max(first, last - 365 * DAY_MS)
  } else if (key === 'custom' && customRange) {
    from = clamp(customRange.from, first, last)
    to = clamp(customRange.to, first, last)
  }

  if (from > to) {
    const swap = from
    from = to
    to = swap
  }

  const fromIndex = findFirstIndexAtOrAfter(normalizedBarTimes, from)
  const toIndex = findLastIndexAtOrBefore(normalizedBarTimes, to)
  return {
    key,
    label:
      key === 'chart'
        ? 'Range from chart'
        : key === '7d'
          ? 'Last 7 days'
          : key === '30d'
            ? 'Last 30 days'
            : key === '90d'
              ? 'Last 90 days'
              : key === '365d'
                ? 'Last 365 days'
                : key === 'custom'
                  ? 'Custom date range'
                  : 'Entire history',
    from: normalizedBarTimes[fromIndex] ?? first,
    to: normalizedBarTimes[toIndex] ?? last,
    fromIndex,
    toIndex,
  }
}

export const formatRangeLabel = (range: ReportRange | null, locale = 'en-US') => {
  if (!range) return '--'
  const formatter = new Intl.DateTimeFormat(locale, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
  return `${formatter.format(new Date(range.from))} - ${formatter.format(new Date(range.to))}`
}
