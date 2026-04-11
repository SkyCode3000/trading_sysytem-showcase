import type { VisibilitySettings } from '../../store/appStore'

type TimeframeUnit =
  | 'ticks'
  | 'seconds'
  | 'minutes'
  | 'hours'
  | 'days'
  | 'weeks'
  | 'months'
  | 'ranges'

const parseTimeframe = (timeframe?: string | null): { unit: TimeframeUnit; value: number } | null => {
  if (!timeframe) return null
  const trimmed = timeframe.trim()
  if (!trimmed) return null
  const match = trimmed.match(/^(\d+)([a-zA-Z]*)$/)
  if (!match) return null
  const value = Number(match[1])
  if (!Number.isFinite(value)) return null
  const unitRaw = match[2] || ''
  const unitLower = unitRaw.toLowerCase()
  if (unitLower === 't' || unitLower === 'tick' || unitLower === 'ticks') {
    return { unit: 'ticks', value }
  }
  if (unitLower === 's') {
    return { unit: 'seconds', value }
  }
  if (unitRaw === 'M' || unitLower === 'mo' || unitLower === 'mon' || unitLower === 'month' || unitLower === 'months') {
    return { unit: 'months', value }
  }
  if (unitLower === '' || unitLower === 'm') {
    return { unit: 'minutes', value }
  }
  if (unitLower === 'h') {
    return { unit: 'hours', value }
  }
  if (unitLower === 'd') {
    return { unit: 'days', value }
  }
  if (unitLower === 'w') {
    return { unit: 'weeks', value }
  }
  if (unitLower === 'r' || unitLower === 'range' || unitLower === 'ranges') {
    return { unit: 'ranges', value }
  }
  return null
}

export const resolveIndicatorVisibility = (
  settings: VisibilitySettings | null | undefined,
  timeframe?: string
): boolean => {
  if (!settings) return true
  const parsed = parseTimeframe(timeframe)
  if (!parsed) return true
  const { unit, value } = parsed
  switch (unit) {
    case 'ticks':
      return settings.ticks
    case 'seconds':
      return settings.seconds.enabled && value >= settings.seconds.min && value <= settings.seconds.max
    case 'minutes':
      return settings.minutes.enabled && value >= settings.minutes.min && value <= settings.minutes.max
    case 'hours':
      return settings.hours.enabled && value >= settings.hours.min && value <= settings.hours.max
    case 'days':
      return settings.days.enabled && value >= settings.days.min && value <= settings.days.max
    case 'weeks':
      return settings.weeks.enabled && value >= settings.weeks.min && value <= settings.weeks.max
    case 'months':
      return settings.months.enabled && value >= settings.months.min && value <= settings.months.max
    case 'ranges':
      return settings.ranges
    default:
      return true
  }
}
