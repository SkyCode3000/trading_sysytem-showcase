import type { GridResult } from '../../lib/api'
import type {
  OptimizerIndexedResult,
  OptimizerResultsMetricSortKey,
  OptimizerResultsSortDirection,
  OptimizerResultsSortKey,
  OptimizerResultsSortState,
} from './resultsTreeTypes'

export const normalizeWinRate = (value: number) => (value > 1 ? value : value * 100)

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
  direction: OptimizerResultsSortDirection,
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

export const compareGridResults = (lhs: GridResult, rhs: GridResult, sortBy?: string | null) => {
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
  sortBy?: string | null,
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
  key: OptimizerResultsSortKey,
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
  key: OptimizerResultsSortKey,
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
  fallbackSortBy?: string | null,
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
        sortState.direction,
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
