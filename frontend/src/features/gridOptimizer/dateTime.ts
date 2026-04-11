export const toLocalDateInput = (timestamp: number) => {
  const date = new Date(timestamp)
  if (Number.isNaN(date.getTime())) return ''
  const offset = date.getTimezoneOffset() * 60_000
  return new Date(timestamp - offset).toISOString().slice(0, 16)
}

export const parseDateInput = (value: string) => {
  if (!value) return null
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return null
  return date.getTime()
}

export const normalizeTimeframeUnit = (unit?: string) => {
  if (!unit) return 'm'
  if (unit === 'M') return 'M'
  const lower = unit.toLowerCase()
  if (lower === 'mo' || lower === 'mon' || lower === 'month' || lower === 'months') return 'M'
  if (lower === 'm') return 'm'
  if (lower === 'h') return 'h'
  if (lower === 'd') return 'd'
  if (lower === 'w') return 'w'
  if (lower === 's') return 's'
  if (lower === 't') return 'T'
  if (lower === 'r') return 'R'
  return unit
}

export const formatTimeframeLabel = (value: string) => {
  const match = value.trim().match(/^(\d+)([a-zA-Z]+)?$/)
  if (!match) return value
  const amount = Number(match[1])
  if (!Number.isFinite(amount)) return value
  const unit = normalizeTimeframeUnit(match[2])
  const unitLabels: Record<string, string> = {
    s: 'second',
    m: 'minute',
    h: 'hour',
    d: 'day',
    w: 'week',
    M: 'month',
    T: 'tick',
    R: 'range',
  }
  const label = unitLabels[unit]
  if (!label) return value
  return `${amount} ${amount === 1 ? label : `${label}s`}`
}

export const parseLocalDateTimeValue = (value: string) => {
  if (!value) return null
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return null
  return date
}

export const formatDateTimeDisplay = (value: string) => {
  const date = parseLocalDateTimeValue(value)
  if (!date) return ''
  const formatted = new Intl.DateTimeFormat(undefined, {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date)
  return formatted.replace(',', '')
}

export const formatDateInputValue = (date: Date) => toLocalDateInput(date.getTime())
