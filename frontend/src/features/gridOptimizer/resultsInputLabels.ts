import type { GridOptimizeRequest, GridResult, InputSchemaItem } from '../../lib/api'
import type { OptimizerParamColumn } from './resultsTreeTypes'

const GENERIC_INPUT_ID_PATTERN = /^input[_-]?(\d+)$/i
const GENERIC_INPUT_TITLE_PATTERN = /^input[\s_-]?(\d+)$/i

export const humanizeOptimizerParamId = (id: string) =>
  id
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\b\w/g, (match) => match.toUpperCase()) || id

const isGenericOptimizerInputLabel = (label?: string | null) =>
  Boolean(label && GENERIC_INPUT_TITLE_PATTERN.test(label.trim()))

const prettifyOptimizerVariableName = (name: string) =>
  name
    .replace(/_/g, ' ')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\b\w/g, (match) => match.toUpperCase())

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

  return prettifyOptimizerVariableName(fallbackName)
}

export const inferOptimizerInputTitlesFromCode = (code?: string | null) => {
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

export const buildOptimizerParamColumns = (
  inputSchema: InputSchemaItem[],
  request?: GridOptimizeRequest | null,
  results: GridResult[] = [],
  strategyCode?: string | null,
) => {
  const inferredTitles = inferOptimizerInputTitlesFromCode(strategyCode)
  const requestedIds = Object.keys(request?.param_overrides ?? {})
  const fallbackIds =
    requestedIds.length > 0
      ? requestedIds
      : Array.from(new Set(results.flatMap((result) => Object.keys(result.inputs ?? {}))))

  if (fallbackIds.length === 0) return []

  const fallbackSet = new Set(fallbackIds)
  const columns: OptimizerParamColumn[] = []
  const seen = new Set<string>()

  for (const input of inputSchema) {
    if (!fallbackSet.has(input.id) || seen.has(input.id)) continue
    seen.add(input.id)
    const inferredTitle = inferredTitles.get(input.id)
    const preferredTitle =
      input.title?.trim() && !isGenericOptimizerInputLabel(input.title) ? input.title.trim() : inferredTitle
    columns.push({
      id: input.id,
      label: preferredTitle || humanizeOptimizerParamId(input.id),
    })
  }

  for (const id of fallbackIds) {
    if (seen.has(id)) continue
    seen.add(id)
    const inferredTitle = inferredTitles.get(id)
    const genericMatch = id.match(GENERIC_INPUT_ID_PATTERN)
    columns.push({
      id,
      label: inferredTitle || (genericMatch ? `Input ${genericMatch[1]}` : humanizeOptimizerParamId(id)),
    })
  }

  return columns
}

export const buildOptimizerInputLabelMap = (inputSchema: InputSchemaItem[]) =>
  new Map(inputSchema.map((input) => [input.id, input.title?.trim() || humanizeOptimizerParamId(input.id)]))

export const formatOptimizerParamValue = (value: unknown) => {
  if (value === null || value === undefined) return '--'
  if (typeof value === 'boolean') return value ? 'True' : 'False'
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return '--'
    if (Number.isInteger(value)) return String(value)
    return value.toFixed(6).replace(/\.?0+$/, '')
  }
  return String(value)
}

export const orderOptimizerInputEntries = (
  inputSchema: InputSchemaItem[],
  values: Record<string, unknown>,
) => {
  const ordered: Array<[string, unknown]> = []
  const seen = new Set<string>()

  for (const input of inputSchema) {
    if (!Object.prototype.hasOwnProperty.call(values, input.id)) continue
    seen.add(input.id)
    ordered.push([input.id, values[input.id]])
  }

  for (const entry of Object.entries(values)) {
    if (seen.has(entry[0])) continue
    ordered.push(entry)
  }

  return ordered
}
