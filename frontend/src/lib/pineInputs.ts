export const COMMON_SOURCE_OPTIONS = [
  'open',
  'high',
  'low',
  'close',
  'volume',
  'hl2',
  'hlc3',
  'ohlc4',
  'hlcc4',
] as const

export const resolveInputParamType = (input: {
  input_kind?: string | null
  param_type?: string | null
  type?: string | null
}) => (input.input_kind || input.param_type || input.type || '').toLowerCase()

export const getInputSelectOptions = (
  paramType: string,
  options?: Array<string | number | boolean> | null
) => {
  if (options && options.length > 0) {
    return options
  }
  if (paramType === 'source') {
    return [...COMMON_SOURCE_OPTIONS]
  }
  return []
}

export const resolveTypedInputOptionValue = (
  options: Array<string | number | boolean>,
  rawValue: string
) => {
  const matched = options.find((option) => String(option) === rawValue)
  return matched ?? rawValue
}

const coerceNumber = (value: unknown) => {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value)
    if (Number.isFinite(parsed)) return parsed
  }
  return null
}

export const colorValueToHex = (value: unknown) => {
  if (typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value.trim())) {
    return value.trim().toUpperCase()
  }
  const numeric = coerceNumber(value)
  if (numeric === null) return '#000000'
  const rgba = numeric >>> 0
  const rgb = rgba > 0xffffff ? rgba >>> 8 : rgba
  return `#${rgb.toString(16).padStart(6, '0').slice(-6).toUpperCase()}`
}

export const hexToColorValue = (hex: string) => {
  const normalized = hex.trim().replace('#', '')
  if (!/^[0-9a-f]{6}$/i.test(normalized)) return 0
  return Number.parseInt(normalized, 16) * 256 + 0xff
}

const pad = (value: number) => String(value).padStart(2, '0')

export const timestampToLocalInputValue = (value: unknown) => {
  const timestamp = coerceNumber(value)
  if (timestamp === null) return ''
  const date = new Date(timestamp)
  if (Number.isNaN(date.getTime())) return ''
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}`
}

export const localInputValueToTimestamp = (value: string, fallback?: unknown) => {
  const parsed = Date.parse(value)
  if (Number.isFinite(parsed)) return parsed
  const fallbackTimestamp = coerceNumber(fallback)
  return fallbackTimestamp ?? Date.now()
}
