import type { GridOptimizeRequest, GridResult, InputSchemaItem } from '../../lib/api'

export interface OptimizerParamColumn {
  id: string
  label: string
}

export interface OptimizerIndexedResult {
  index: number
  result: GridResult
}

export interface OptimizerTimeframeGroup {
  key: string
  timeframe: string
  rows: OptimizerIndexedResult[]
  bestResult: GridResult | null
}

export interface OptimizerSymbolGroup {
  symbol: string
  rows: OptimizerIndexedResult[]
  timeframes: OptimizerTimeframeGroup[]
  bestResult: GridResult | null
}

export type OptimizerResultsSortDirection = 'asc' | 'desc'
export type OptimizerResultsMetricSortKey =
  | 'total_return_pct'
  | 'num_trades'
  | 'win_rate'
  | 'max_drawdown_pct'
  | 'sharpe_ratio'
  | 'profit_factor'
export type OptimizerResultsSortKey =
  | 'rank'
  | OptimizerResultsMetricSortKey
  | `param:${string}`

export interface OptimizerResultsSortState {
  key: OptimizerResultsSortKey
  direction: OptimizerResultsSortDirection
}

const normalizeWinRate = (value: number) => (value > 1 ? value : value * 100)
const GENERIC_INPUT_ID_PATTERN = /^input[_-]?(\d+)$/i
const GENERIC_INPUT_TITLE_PATTERN = /^input[\s_-]?(\d+)$/i

const compareNumbers = (lhs: number, rhs: number, direction: 'asc' | 'desc') => {
  if (lhs === rhs) return 0
  return direction === 'asc' ? lhs - rhs : rhs - lhs
}

const compareStrings = (lhs: string, rhs: string, direction: 'asc' | 'desc') => {
  const result = lhs.localeCompare(rhs, undefined, { numeric: true, sensitivity: 'base' })
  return direction === 'asc' ? result : -result
}

const compareUnknownValues = (
  lhs: unknown,
  rhs: unknown,
  direction: OptimizerResultsSortDirection
) => {
  const lhsMissing = lhs === null || lhs === undefined || lhs === ''
  const rhsMissing = rhs === null || rhs === undefined || rhs === ''

  if (lhsMissing || rhsMissing) {
    if (lhsMissing === rhsMissing) return 0
    return lhsMissing ? 1 : -1
  }

  if (typeof lhs === 'boolean' || typeof rhs === 'boolean') {
    return compareNumbers(Number(Boolean(lhs)), Number(Boolean(rhs)), direction)
  }

  if (typeof lhs === 'number' && typeof rhs === 'number' && Number.isFinite(lhs) && Number.isFinite(rhs)) {
    return compareNumbers(lhs, rhs, direction)
  }

  return compareStrings(String(lhs), String(rhs), direction)
}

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

const getSortMetric = (result: GridResult, sortBy?: string | null) => {
  switch (sortBy) {
    case 'sharpe':
      return result.sharpe_ratio
    case 'profit_factor':
      return result.profit_factor ?? 0
    case 'win_rate':
      return normalizeWinRate(result.win_rate)
    case 'min_drawdown':
      return result.max_drawdown_pct
    case 'total_return':
    default:
      return result.total_return_pct
  }
}

const compareGridResults = (lhs: GridResult, rhs: GridResult, sortBy?: string | null) => {
  const direction = sortBy === 'min_drawdown' ? 'asc' : 'desc'
  const primary = compareNumbers(getSortMetric(lhs, sortBy), getSortMetric(rhs, sortBy), direction)
  if (primary !== 0) return primary

  const returnCompare = compareNumbers(lhs.total_return_pct, rhs.total_return_pct, 'desc')
  if (returnCompare !== 0) return returnCompare

  const sharpeCompare = compareNumbers(lhs.sharpe_ratio, rhs.sharpe_ratio, 'desc')
  if (sharpeCompare !== 0) return sharpeCompare

  const winRateCompare = compareNumbers(normalizeWinRate(lhs.win_rate), normalizeWinRate(rhs.win_rate), 'desc')
  if (winRateCompare !== 0) return winRateCompare

  const drawdownCompare = compareNumbers(lhs.max_drawdown_pct, rhs.max_drawdown_pct, 'asc')
  if (drawdownCompare !== 0) return drawdownCompare

  const tradesCompare = compareNumbers(lhs.num_trades, rhs.num_trades, 'desc')
  if (tradesCompare !== 0) return tradesCompare

  return 0
}

export const getDefaultOptimizerResultsSort = (
  sortBy?: string | null
): OptimizerResultsSortState => {
  switch (sortBy) {
    case 'sharpe':
      return { key: 'sharpe_ratio', direction: 'desc' }
    case 'profit_factor':
      return { key: 'profit_factor', direction: 'desc' }
    case 'win_rate':
      return { key: 'win_rate', direction: 'desc' }
    case 'min_drawdown':
      return { key: 'max_drawdown_pct', direction: 'asc' }
    case 'total_return':
    default:
      return { key: 'total_return_pct', direction: 'desc' }
  }
}

export const getOptimizerResultsSortDefaultDirection = (
  key: OptimizerResultsSortKey
): OptimizerResultsSortDirection => {
  switch (key) {
    case 'rank':
    case 'max_drawdown_pct':
      return 'asc'
    case 'total_return_pct':
    case 'num_trades':
    case 'win_rate':
    case 'sharpe_ratio':
    case 'profit_factor':
      return 'desc'
    default:
      return key.startsWith('param:') ? 'asc' : 'desc'
  }
}

export const toggleOptimizerResultsSort = (
  current: OptimizerResultsSortState,
  key: OptimizerResultsSortKey
): OptimizerResultsSortState => {
  if (current.key === key) {
    return {
      key,
      direction: current.direction === 'asc' ? 'desc' : 'asc',
    }
  }

  return {
    key,
    direction: getOptimizerResultsSortDefaultDirection(key),
  }
}

export const sortOptimizerIndexedResults = (
  rows: OptimizerIndexedResult[],
  sortState: OptimizerResultsSortState,
  fallbackSortBy?: string | null
) =>
  [...rows].sort((lhs, rhs) => {
    let primary = 0

    if (sortState.key === 'rank') {
      primary = compareNumbers(lhs.index, rhs.index, sortState.direction)
    } else if (sortState.key.startsWith('param:')) {
      const inputId = sortState.key.slice('param:'.length)
      primary = compareUnknownValues(
        lhs.result.inputs?.[inputId],
        rhs.result.inputs?.[inputId],
        sortState.direction
      )
    } else {
      const metric = sortState.key as OptimizerResultsMetricSortKey
      primary = compareNumbers(lhs.result[metric], rhs.result[metric], sortState.direction)
    }

    if (primary !== 0) return primary

    const fallback = compareGridResults(lhs.result, rhs.result, fallbackSortBy)
    if (fallback !== 0) return fallback

    return lhs.index - rhs.index
  })

export const buildOptimizerParamColumns = (
  inputSchema: InputSchemaItem[],
  request?: GridOptimizeRequest | null,
  results: GridResult[] = [],
  strategyCode?: string | null
) => {
  const inferredTitles = inferOptimizerInputTitlesFromCode(strategyCode)
  const requestedIds = Object.keys(request?.param_overrides ?? {})
  const fallbackIds =
    requestedIds.length > 0
      ? requestedIds
      : Array.from(
          new Set(results.flatMap((result) => Object.keys(result.inputs ?? {})))
        )

  if (fallbackIds.length === 0) return []

  const fallbackSet = new Set(fallbackIds)
  const columns: OptimizerParamColumn[] = []
  const seen = new Set<string>()

  for (const input of inputSchema) {
    if (!fallbackSet.has(input.id) || seen.has(input.id)) continue
    seen.add(input.id)
    const inferredTitle = inferredTitles.get(input.id)
    const preferredTitle =
      input.title?.trim() && !isGenericOptimizerInputLabel(input.title)
        ? input.title.trim()
        : inferredTitle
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
      label:
        inferredTitle ||
        (genericMatch ? `Input ${genericMatch[1]}` : humanizeOptimizerParamId(id)),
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
  values: Record<string, unknown>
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

export const groupOptimizerResults = (results: GridResult[], sortBy?: string | null) => {
  const symbolMap = new Map<
    string,
    {
      symbol: string
      rows: OptimizerIndexedResult[]
      timeframeMap: Map<string, OptimizerIndexedResult[]>
    }
  >()

  results.forEach((result, index) => {
    let symbolEntry = symbolMap.get(result.symbol)
    if (!symbolEntry) {
      symbolEntry = {
        symbol: result.symbol,
        rows: [],
        timeframeMap: new Map<string, OptimizerIndexedResult[]>(),
      }
      symbolMap.set(result.symbol, symbolEntry)
    }

    const row = { index, result }
    symbolEntry.rows.push(row)

    const timeframeRows = symbolEntry.timeframeMap.get(result.timeframe)
    if (timeframeRows) timeframeRows.push(row)
    else symbolEntry.timeframeMap.set(result.timeframe, [row])
  })

  return Array.from(symbolMap.values()).map<OptimizerSymbolGroup>((symbolEntry) => {
    const sortedRows = [...symbolEntry.rows].sort((lhs, rhs) =>
      compareGridResults(lhs.result, rhs.result, sortBy)
    )

    const timeframes = Array.from(symbolEntry.timeframeMap.entries()).map<OptimizerTimeframeGroup>(
      ([timeframe, rows]) => {
        const sortedTimeframeRows = [...rows].sort((lhs, rhs) =>
          compareGridResults(lhs.result, rhs.result, sortBy)
        )
        return {
          key: `${symbolEntry.symbol}::${timeframe}`,
          timeframe,
          rows: sortedTimeframeRows,
          bestResult: sortedTimeframeRows[0]?.result ?? null,
        }
      }
    )

    return {
      symbol: symbolEntry.symbol,
      rows: sortedRows,
      timeframes,
      bestResult: sortedRows[0]?.result ?? null,
    }
  })
}
