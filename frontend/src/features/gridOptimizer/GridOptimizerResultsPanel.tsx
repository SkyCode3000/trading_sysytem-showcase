import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { Gauge, Play } from 'lucide-react'
import type { GridOptimizeRequest, GridResult, InputSchemaItem } from '../../lib/api'
import { Panel, PanelContent, PanelHeader, PanelTitle } from '../../components/ui/Panel'
import Button from '../../components/ui/Button'
import { formatOptimizerResultCount } from './gridOptimizerResultFormatters'
import GridOptimizerResultsTable from './GridOptimizerResultsTable'
import {
  buildOptimizerParamColumns,
  getDefaultOptimizerResultsSort,
  groupOptimizerResults,
  sortOptimizerIndexedResults,
  toggleOptimizerResultsSort,
  type OptimizerResultsSortKey,
} from './resultsTree'

interface GridOptimizerResultsPanelProps {
  resultsPortal?: HTMLElement | null
  results: GridResult[]
  totalConfigs: number
  executionTime: number
  activeRunId: string | null
  activeRunRequest: GridOptimizeRequest | null
  activeRunInputSchema: InputSchemaItem[]
  scriptCode?: string | null
  onOpenNewRun?: () => void
  onOpenResultInStudio?: (result: GridResult) => void
  onCreateBotFromResult?: (result: GridResult) => void
}

export default function GridOptimizerResultsPanel({
  resultsPortal,
  results,
  totalConfigs,
  executionTime,
  activeRunId,
  activeRunRequest,
  activeRunInputSchema,
  scriptCode,
  onOpenNewRun,
  onOpenResultInStudio,
  onCreateBotFromResult,
}: GridOptimizerResultsPanelProps) {
  const shouldShow = results.length > 0 || Boolean(resultsPortal)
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

  useEffect(() => {
    setTableSort(getDefaultOptimizerResultsSort(activeRunRequest?.sort_by))
    setExpandedSymbols(new Set())
    setExpandedTimeframes(new Set())
  }, [activeRunId, activeRunRequest?.sort_by])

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

  if (!shouldShow) return null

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

  const panel = (
    <Panel
      className={`flex flex-col border-border/70 bg-[hsl(var(--surface-soft)/0.08)] shadow-none ${resultsPortal ? 'h-full min-h-0 rounded-none border-0 bg-transparent shadow-none' : ''}`}
    >
      <PanelHeader
        className={
          resultsPortal
            ? 'border-b border-border/55 bg-transparent px-4 pb-3 pt-4'
            : 'px-4 py-3'
        }
      >
        <PanelTitle>
          {totalConfigs > 0
            ? `Results (${formatOptimizerResultCount(results.length)} of ${formatOptimizerResultCount(totalConfigs)} configs)`
            : `Results (${formatOptimizerResultCount(results.length)})`}
        </PanelTitle>
        <div className="flex items-center gap-3 text-xs text-muted-foreground">
          {paramColumns.length > 0 && <span>{formatOptimizerResultCount(paramColumns.length)} scanned params</span>}
          {executionTime > 0 && <span>{formatOptimizerResultCount(executionTime)} ms</span>}
        </div>
      </PanelHeader>
      {results.length > 0 ? (
        <GridOptimizerResultsTable
          activeRunId={activeRunId}
          groupedResults={groupedResults}
          expandedSymbols={expandedSymbols}
          expandedTimeframes={expandedTimeframes}
          paramColumns={paramColumns}
          sortedRowsByTimeframeKey={sortedRowsByTimeframeKey}
          tableSort={tableSort}
          onToggleSort={handleToggleSort}
          onToggleSymbol={toggleSymbol}
          onToggleTimeframe={toggleTimeframe}
          onOpenResultInStudio={onOpenResultInStudio}
          onCreateBotFromResult={onCreateBotFromResult}
        />
      ) : (
        <PanelContent className="flex min-h-[360px] items-center justify-center text-center">
          <div className="max-w-md">
            <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.22)] text-[hsl(var(--primary)/0.92)]">
              <Gauge size={18} />
            </div>
            <div className="mt-4 text-base font-semibold text-foreground">
              Build an optimization run
            </div>
            <div className="mt-2 text-sm leading-6 text-muted-foreground">
              Choose a saved script, market scope and parameter grid. Results will appear here with the best configurations ready to open in Studio or convert into bots.
            </div>
            {onOpenNewRun ? (
              <Button className="mt-5 rounded-lg" onClick={onOpenNewRun}>
                <Play size={14} fill="currentColor" />
                Configure run
              </Button>
            ) : null}
          </div>
        </PanelContent>
      )}
    </Panel>
  )

  return resultsPortal ? createPortal(panel, resultsPortal) : panel
}
