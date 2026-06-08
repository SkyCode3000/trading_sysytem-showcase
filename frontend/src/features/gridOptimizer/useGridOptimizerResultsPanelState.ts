import { useEffect, useMemo, useState } from 'react'
import type { GridOptimizeRequest, GridResult, InputSchemaItem } from '../../lib/api'
import { canBuildRobustnessCube } from './gridOptimizerRobustnessCubeModel'
import {
  buildOptimizerParamColumns,
  getDefaultOptimizerResultsSort,
  groupOptimizerResults,
  sortOptimizerIndexedResults,
  toggleOptimizerResultsSort,
  type OptimizerResultsSortKey,
} from './resultsTree'
import type { OptimizerResultsView } from './GridOptimizerResultsPanelTypes'

type UseGridOptimizerResultsPanelStateArgs = {
  activeRunId: string | null
  activeRunInputSchema: InputSchemaItem[]
  activeRunRequest: GridOptimizeRequest | null
  results: GridResult[]
  scriptCode?: string | null
}

export function useGridOptimizerResultsPanelState({
  activeRunId,
  activeRunInputSchema,
  activeRunRequest,
  results,
  scriptCode,
}: UseGridOptimizerResultsPanelStateArgs) {
  const paramColumns = useMemo(
    () => buildOptimizerParamColumns(activeRunInputSchema, activeRunRequest, results, scriptCode),
    [activeRunInputSchema, activeRunRequest, results, scriptCode],
  )
  const groupedResults = useMemo(
    () => groupOptimizerResults(results, activeRunRequest?.sort_by),
    [activeRunRequest?.sort_by, results],
  )
  const [tableSort, setTableSort] = useState(() => getDefaultOptimizerResultsSort(activeRunRequest?.sort_by))
  const [expandedSymbols, setExpandedSymbols] = useState<Set<string>>(new Set())
  const [expandedTimeframes, setExpandedTimeframes] = useState<Set<string>>(new Set())
  const [resultsView, setResultsView] = useState<OptimizerResultsView>('table')
  const [adaptiveSummaryCollapsed, setAdaptiveSummaryCollapsed] = useState(false)
  const canShowRobustnessMap = results.length > 0 && paramColumns.length >= 2
  const canShowRobustnessCube = canBuildRobustnessCube(results, paramColumns)

  useEffect(() => {
    setTableSort(getDefaultOptimizerResultsSort(activeRunRequest?.sort_by))
    setExpandedSymbols(new Set())
    setExpandedTimeframes(new Set())
    setResultsView('table')
    setAdaptiveSummaryCollapsed(false)
  }, [activeRunId, activeRunRequest?.sort_by])

  useEffect(() => {
    if (
      (!canShowRobustnessMap && resultsView === 'robustness') ||
      (!canShowRobustnessCube && resultsView === 'cube')
    ) {
      setResultsView('table')
    }
  }, [canShowRobustnessCube, canShowRobustnessMap, resultsView])

  useEffect(() => {
    if (resultsView === 'cube') {
      setAdaptiveSummaryCollapsed(true)
    }
  }, [resultsView])

  useEffect(() => {
    if (!tableSort.key.startsWith('param:')) return
    const inputId = tableSort.key.slice('param:'.length)
    if (paramColumns.some((column) => column.id === inputId)) return
    setTableSort(getDefaultOptimizerResultsSort(activeRunRequest?.sort_by))
  }, [activeRunRequest?.sort_by, paramColumns, tableSort.key])

  useEffect(() => {
    if (groupedResults.length === 0) {
      setExpandedSymbols(new Set())
      setExpandedTimeframes(new Set())
      return
    }

    setExpandedSymbols((prev) => {
      if (prev.size > 0) return prev
      return new Set([groupedResults[0].symbol])
    })

    setExpandedTimeframes((prev) => {
      if (prev.size > 0) return prev
      const firstTimeframeKey = groupedResults[0].timeframes[0]?.key
      return firstTimeframeKey ? new Set([firstTimeframeKey]) : new Set()
    })
  }, [groupedResults])

  const sortedRowsByTimeframeKey = useMemo(() => {
    const next = new Map<string, (typeof groupedResults)[number]['timeframes'][number]['rows']>()
    for (const symbolGroup of groupedResults) {
      for (const timeframeGroup of symbolGroup.timeframes) {
        next.set(
          timeframeGroup.key,
          sortOptimizerIndexedResults(timeframeGroup.rows, tableSort, activeRunRequest?.sort_by),
        )
      }
    }
    return next
  }, [activeRunRequest?.sort_by, groupedResults, tableSort])

  const handleToggleSort = (key: OptimizerResultsSortKey) => {
    setTableSort((current) => toggleOptimizerResultsSort(current, key))
  }

  const toggleSymbol = (symbol: string, firstTimeframeKey?: string) => {
    setExpandedSymbols((prev) => {
      const next = new Set(prev)
      if (next.has(symbol)) next.delete(symbol)
      else next.add(symbol)
      return next
    })

    setExpandedTimeframes((prev) => {
      const next = new Set(prev)
      if (expandedSymbols.has(symbol)) {
        for (const key of Array.from(next)) {
          if (key.startsWith(`${symbol}::`)) next.delete(key)
        }
      } else if (firstTimeframeKey) {
        next.add(firstTimeframeKey)
      }
      return next
    })
  }

  const toggleTimeframe = (key: string) => {
    setExpandedTimeframes((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  return {
    adaptiveSummaryCollapsed,
    canShowRobustnessCube,
    canShowRobustnessMap,
    expandedSymbols,
    expandedTimeframes,
    groupedResults,
    handleToggleSort,
    paramColumns,
    resultsView,
    setAdaptiveSummaryCollapsed,
    setResultsView,
    sortedRowsByTimeframeKey,
    tableSort,
    toggleSymbol,
    toggleTimeframe,
  }
}
