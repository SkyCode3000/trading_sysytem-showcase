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

const normalizeWinRate = (value: number) => (value > 1 ? value : value * 100)

const compareNumbers = (lhs: number, rhs: number, direction: 'asc' | 'desc') => {
  if (lhs === rhs) return 0
  return direction === 'asc' ? lhs - rhs : rhs - lhs
}

export const humanizeOptimizerParamId = (id: string) =>
  id
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\b\w/g, (match) => match.toUpperCase()) || id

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

export const buildOptimizerParamColumns = (
  inputSchema: InputSchemaItem[],
  request?: GridOptimizeRequest | null,
  results: GridResult[] = []
) => {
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
    columns.push({
      id: input.id,
      label: input.title?.trim() || humanizeOptimizerParamId(input.id),
    })
  }

  for (const id of fallbackIds) {
    if (seen.has(id)) continue
    seen.add(id)
    columns.push({
      id,
      label: humanizeOptimizerParamId(id),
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
