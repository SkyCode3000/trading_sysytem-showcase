export const normalizeTimeframe = (value: string): string => {
  const trimmed = value.trim()
  if (!trimmed) return value
  const match = trimmed.match(/^(\d+)([a-zA-Z]*)$/)
  if (!match) return trimmed
  const amount = match[1]
  const unit = match[2]
  if (!unit) {
    return `${amount}m`
  }
  const lower = unit.toLowerCase()
  if (lower === 'm' || lower === 'min' || lower === 'mins' || lower === 'minute' || lower === 'minutes') {
    return `${amount}m`
  }
  if (lower === 'h' || lower === 'hr' || lower === 'hour' || lower === 'hours') {
    return `${amount}h`
  }
  if (lower === 'd' || lower === 'day' || lower === 'days') {
    return `${amount}d`
  }
  if (lower === 'w' || lower === 'week' || lower === 'weeks') {
    return `${amount}w`
  }
  if (lower === 'mo' || lower === 'mon' || lower === 'month' || lower === 'months') {
    return `${amount}M`
  }
  if (unit === 'M') {
    return `${amount}M`
  }
  return `${amount}${unit}`
}
