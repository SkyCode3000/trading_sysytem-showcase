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

type InputLabelSource = {
  id: string
  title?: string | null
  input_kind?: string | null
  param_type?: string | null
  type?: string | null
  default?: unknown
  default_value?: unknown
}

const GENERIC_INPUT_ID_PATTERN = /^input[_-]?(\d+)$/i
const GENERIC_INPUT_TITLE_PATTERN = /^input[\s_-]?(\d+)$/i

export const resolveInputParamType = (input: {
  input_kind?: string | null
  param_type?: string | null
  type?: string | null
}) => (input.input_kind || input.param_type || input.type || '').toLowerCase()

export const isGenericInputLabel = (label?: string | null) =>
  Boolean(label && GENERIC_INPUT_TITLE_PATTERN.test(label.trim()))

export const humanizeInputId = (id: string) =>
  id
    .replace(/[_-]+/g, ' ')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Za-z])(\d+)/g, '$1 $2')
    .replace(/(\d+)([A-Za-z])/g, '$1 $2')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\b\w/g, (match) => match.toUpperCase()) || id

const defaultInputValue = (input: InputLabelSource) =>
  input.default_value !== undefined ? input.default_value : input.default

const labelFromInputType = (input: InputLabelSource) => {
  const inputType = resolveInputParamType(input)
  const defaultValue = defaultInputValue(input)
  if (inputType === 'source' && typeof defaultValue === 'string' && defaultValue.trim()) {
    return `Source: ${humanizeInputId(defaultValue)}`
  }
  if (inputType === 'timeframe') return 'Timeframe'
  if (inputType === 'symbol') return 'Symbol'
  if (inputType === 'session') return 'Session'
  if (inputType === 'time') return 'Time'
  if (inputType === 'color') return 'Color'
  return null
}

export const resolveInputLabel = (
  input: InputLabelSource,
  inferredTitle?: string | null,
) => {
  const title = input.title?.trim()
  if (title && !isGenericInputLabel(title)) return title

  const inferred = inferredTitle?.trim()
  if (inferred && !isGenericInputLabel(inferred)) return inferred

  const typeLabel = labelFromInputType(input)
  if (typeLabel) return typeLabel

  if (GENERIC_INPUT_ID_PATTERN.test(input.id)) return humanizeInputId(input.id)
  return humanizeInputId(input.id)
}

const splitTopLevelArgs = (input: string) => {
  const args: string[] = []
  let current = ''
  let depth = 0
  let quote: '"' | "'" | null = null
  let escaped = false

  for (const char of input) {
    current += char
    if (quote) {
      if (escaped) {
        escaped = false
        continue
      }
      if (char === '\\') {
        escaped = true
        continue
      }
      if (char === quote) quote = null
      continue
    }
    if (char === '"' || char === "'") {
      quote = char
      continue
    }
    if (char === '(' || char === '[' || char === '{') {
      depth += 1
      continue
    }
    if (char === ')' || char === ']' || char === '}') {
      depth = Math.max(0, depth - 1)
      continue
    }
    if (char === ',' && depth === 0) {
      args.push(current.slice(0, -1).trim())
      current = ''
    }
  }

  const tail = current.trim()
  if (tail) args.push(tail)
  return args
}

const extractQuotedString = (value: string) => {
  const match = value.match(/(['"])((?:\\.|(?!\1).)*)\1/)
  if (!match) return null
  return match[2].replace(/\\(['"])/g, '$1')
}

const extractInputLabelFromArgs = (argsSource: string, fallbackName: string) => {
  const args = splitTopLevelArgs(argsSource)
  const namedTitleArg = args.find((arg) => /^\s*title\s*=/.test(arg))
  const namedTitle = namedTitleArg ? extractQuotedString(namedTitleArg) : null
  if (namedTitle && namedTitle.trim()) return namedTitle.trim()

  if (args.length >= 2) {
    const positionalTitle = extractQuotedString(args[1])
    if (positionalTitle && positionalTitle.trim()) return positionalTitle.trim()
  }

  return humanizeInputId(fallbackName)
}

export const inferInputTitlesFromCode = (code?: string | null) => {
  if (!code) return new Map<string, string>()

  const titles = new Map<string, string>()
  let index = 0
  let cursor = 0

  while (cursor < code.length) {
    const matchIndex = code.slice(cursor).search(/\binput(?:\.[A-Za-z_]\w*)?\s*\(/)
    if (matchIndex === -1) break
    const absoluteStart = cursor + matchIndex
    const prefix = code.slice(0, absoluteStart)
    const lastLineBreak = Math.max(prefix.lastIndexOf('\n'), prefix.lastIndexOf(';'))
    const statementStart = lastLineBreak === -1 ? 0 : lastLineBreak + 1
    const statement = code.slice(statementStart, absoluteStart)
    const variableMatch = statement.match(/([A-Za-z_]\w*)\s*=\s*$/)
    const fallbackName = variableMatch?.[1] ?? `input_${index}`

    const openParenIndex = code.indexOf('(', absoluteStart)
    if (openParenIndex === -1) break

    let depth = 1
    let position = openParenIndex + 1
    let quote: '"' | "'" | null = null
    let escaped = false
    while (position < code.length && depth > 0) {
      const char = code[position]
      if (quote) {
        if (escaped) {
          escaped = false
        } else if (char === '\\') {
          escaped = true
        } else if (char === quote) {
          quote = null
        }
        position += 1
        continue
      }
      if (char === '"' || char === "'") {
        quote = char
        position += 1
        continue
      }
      if (char === '(') depth += 1
      else if (char === ')') depth -= 1
      position += 1
    }

    const argsSource = code.slice(openParenIndex + 1, Math.max(openParenIndex + 1, position - 1))
    titles.set(`input_${index}`, extractInputLabelFromArgs(argsSource, fallbackName))
    index += 1
    cursor = position
  }

  return titles
}

export const applyInferredInputTitles = <T extends InputLabelSource>(
  inputs: T[],
  code?: string | null,
) => {
  const inferredTitles = inferInputTitlesFromCode(code)
  return inputs.map((input) => ({
    ...input,
    title: resolveInputLabel(input, inferredTitles.get(input.id)),
  }))
}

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
