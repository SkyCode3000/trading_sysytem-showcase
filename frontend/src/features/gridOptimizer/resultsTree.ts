import type { GridResult } from '../../lib/api'
import { compareGridResults } from './resultsSorting'
import type {
  OptimizerIndexedResult,
  OptimizerSymbolGroup,
  OptimizerTimeframeGroup,
} from './resultsTreeTypes'

export type {
  OptimizerIndexedResult,
  OptimizerParamColumn,
  OptimizerResultsMetricSortKey,
  OptimizerResultsSortDirection,
  OptimizerResultsSortKey,
  OptimizerResultsSortState,
  OptimizerSymbolGroup,
  OptimizerTimeframeGroup,
} from './resultsTreeTypes'
export {
  buildOptimizerInputLabelMap,
  buildOptimizerParamColumns,
  formatOptimizerParamValue,
  humanizeOptimizerParamId,
  inferOptimizerInputTitlesFromCode,
  orderOptimizerInputEntries,
} from './resultsInputLabels'
export {
  getDefaultOptimizerResultsSort,
  getOptimizerResultsSortDefaultDirection,
  sortOptimizerIndexedResults,
  toggleOptimizerResultsSort,
} from './resultsSorting'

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
      compareGridResults(lhs.result, rhs.result, sortBy),
    )

    const timeframes = Array.from(symbolEntry.timeframeMap.entries()).map<OptimizerTimeframeGroup>(
      ([timeframe, rows]) => {
        const sortedTimeframeRows = [...rows].sort((lhs, rhs) =>
          compareGridResults(lhs.result, rhs.result, sortBy),
        )
        return {
          key: `${symbolEntry.symbol}::${timeframe}`,
          timeframe,
          rows: sortedTimeframeRows,
          bestResult: sortedTimeframeRows[0]?.result ?? null,
        }
      },
    )

    return {
      symbol: symbolEntry.symbol,
      rows: sortedRows,
      timeframes,
      bestResult: sortedRows[0]?.result ?? null,
    }
  })
}
