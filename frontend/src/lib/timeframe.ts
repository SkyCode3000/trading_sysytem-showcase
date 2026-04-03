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
  if (
    lower === 'm' ||
    lower === 'min' ||
    lower === 'mins' ||
    lower === 'minute' ||
    lower === 'minutes'
  ) {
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

export const timeframeToMs = (value: string): number | null => {
  const normalized = normalizeTimeframe(value)
  const match = normalized.match(/^(\d+)([a-zA-Z]*)$/)
  if (!match) return null

  const amount = Number(match[1])
  const unit = match[2] || 'm'
  if (!Number.isFinite(amount) || amount <= 0) return null

  switch (unit) {
    case 's':
      return amount * 1000
    case 'm':
      return amount * 60 * 1000
    case 'h':
      return amount * 60 * 60 * 1000
    case 'd':
      return amount * 24 * 60 * 60 * 1000
    case 'w':
      return amount * 7 * 24 * 60 * 60 * 1000
    case 'M':
      return amount * 30 * 24 * 60 * 60 * 1000
    default:
      return null
  }
}
