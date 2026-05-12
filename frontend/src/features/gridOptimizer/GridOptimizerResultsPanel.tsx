import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import type {
  GridOptimizeRequest,
  GridResult,
  InputSchemaItem,
  OptimizerAdaptiveDiagnostics,
} from '../../lib/api'
import { Panel, PanelHeader, PanelTitle } from '../../components/ui/Panel'
import { formatOptimizerResultCount } from './gridOptimizerResultFormatters'
import GridOptimizerAdaptiveSummary from './GridOptimizerAdaptiveSummary'
import GridOptimizerResultsEmptyState from './GridOptimizerResultsEmptyState'
import GridOptimizerResultsTable from './GridOptimizerResultsTable'
import { buildOptimizerResultsScopeLabel } from './gridOptimizerResultsPanelModel'
import {
  buildOptimizerParamColumns,
  getDefaultOptimizerResultsSort,
  groupOptimizerResults,
  sortOptimizerIndexedResults,
  toggleOptimizerResultsSort,
  type OptimizerResultsSortKey,
} from './resultsTree'
import {
  isNarrowExactVerificationRun,
  optimizerResultSignature,
} from './optimizerResultIdentity'

interface GridOptimizerResultsPanelProps {
  resultsPortal?: HTMLElement | null
  results: GridResult[]
  totalConfigs: number
  evaluatedConfigs?: number | null
  searchExhaustive?: boolean | null
  adaptiveDiagnostics?: OptimizerAdaptiveDiagnostics | null
  executionTime: number
  activeRunId: string | null
  activeRunRequest: GridOptimizeRequest | null
  activeRunInputSchema: InputSchemaItem[]
  relatedCandidateRun?: {
    id: string
    name?: string | null
    request: GridOptimizeRequest
    results: GridResult[]
  } | null
  isLoadingRelatedCandidateRun?: boolean
  scriptCode?: string | null
  onOpenNewRun?: () => void
  onOpenResultInStudio?: (result: GridResult) => void
  onCreateBotFromResult?: (result: GridResult) => void
}

export default function GridOptimizerResultsPanel({
  resultsPortal,
  results,
  totalConfigs,
  evaluatedConfigs,
  searchExhaustive,
  adaptiveDiagnostics,
  executionTime,
  activeRunId,
  activeRunRequest,
  activeRunInputSchema,
  relatedCandidateRun,
  isLoadingRelatedCandidateRun,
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
  const isExactVerification = isNarrowExactVerificationRun({
    request: activeRunRequest,
    resultCount: results.length,
    totalConfigs,
  })
  const highlightedResultSignature =
    isExactVerification && results[0] ? optimizerResultSignature(results[0]) : null
  const relatedParamColumns = useMemo(
    () =>
      relatedCandidateRun
        ? buildOptimizerParamColumns(
            activeRunInputSchema,
            relatedCandidateRun.request,
            relatedCandidateRun.results,
            relatedCandidateRun.request.code,
          )
        : [],
    [activeRunInputSchema, relatedCandidateRun],
  )
  const relatedGroupedResults = useMemo(
    () =>
      relatedCandidateRun
        ? groupOptimizerResults(relatedCandidateRun.results, relatedCandidateRun.request.sort_by)
        : [],
    [relatedCandidateRun],
  )
  const relatedExpandedSymbols = useMemo(
    () => new Set(relatedGroupedResults.map((group) => group.symbol)),
    [relatedGroupedResults],
  )
  const relatedExpandedTimeframes = useMemo(
    () =>
      new Set(
        relatedGroupedResults.flatMap((group) =>
          group.timeframes.map((timeframe) => timeframe.key),
        ),
      ),
    [relatedGroupedResults],
  )
  const relatedSortedRowsByTimeframeKey = useMemo(() => {
    const next = new Map<string, (typeof relatedGroupedResults)[number]['timeframes'][number]['rows']>()
    for (const symbolGroup of relatedGroupedResults) {
      for (const timeframeGroup of symbolGroup.timeframes) {
        next.set(
          timeframeGroup.key,
          sortOptimizerIndexedResults(
            timeframeGroup.rows,
            tableSort,
            relatedCandidateRun?.request.sort_by,
          ),
        )
      }
    }
    return next
  }, [relatedCandidateRun?.request.sort_by, relatedGroupedResults, tableSort])

  if (!shouldShow) return null

  const effectiveEvaluatedConfigs =
    evaluatedConfigs ?? (searchExhaustive === false ? results.length : totalConfigs)
  const resultScopeLabel = buildOptimizerResultsScopeLabel({
    effectiveEvaluatedConfigs,
    resultCount: results.length,
    searchExhaustive,
    totalConfigs,
  })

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
        <PanelTitle>{resultScopeLabel}</PanelTitle>
        <div className="flex items-center gap-3 text-xs text-muted-foreground">
          {paramColumns.length > 0 && <span>{formatOptimizerResultCount(paramColumns.length)} scanned params</span>}
          {searchExhaustive === false && adaptiveDiagnostics ? (
            <span>{adaptiveDiagnostics.coverage_pct.toFixed(2)}% coverage</span>
          ) : null}
          {executionTime > 0 && <span>{formatOptimizerResultCount(executionTime)} ms</span>}
        </div>
      </PanelHeader>

      <GridOptimizerAdaptiveSummary
        adaptiveDiagnostics={adaptiveDiagnostics}
        effectiveEvaluatedConfigs={effectiveEvaluatedConfigs}
        totalConfigs={totalConfigs}
      />

      {isExactVerification ? (
        <div className="border-b border-primary/20 bg-primary/10 px-4 py-3 text-sm">
          <div className="font-semibold text-primary">Exact verification of selected candidate</div>
          <div className="mt-1 text-xs text-muted-foreground">
            The highlighted row is the candidate being checked exactly. Other candidates from the source scan stay visible below for comparison.
          </div>
        </div>
      ) : null}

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
          highlightedResultSignature={highlightedResultSignature}
          onOpenResultInStudio={onOpenResultInStudio}
          onCreateBotFromResult={onCreateBotFromResult}
        />
      ) : (
        <GridOptimizerResultsEmptyState onOpenNewRun={onOpenNewRun} />
      )}

      {isExactVerification ? (
        <div className="border-t border-border/70">
          <div className="flex items-center justify-between gap-3 px-4 py-3">
            <div>
              <div className="text-sm font-semibold text-foreground">Other source candidates</div>
              <div className="mt-1 text-xs text-muted-foreground">
                {relatedCandidateRun
                  ? `${relatedCandidateRun.name ?? 'Source scan'} · ${formatOptimizerResultCount(relatedCandidateRun.results.length)} candidates`
                  : isLoadingRelatedCandidateRun
                    ? 'Loading source scan candidates...'
                    : 'No source scan candidates found yet.'}
              </div>
            </div>
          </div>
          {relatedCandidateRun && relatedCandidateRun.results.length > 0 ? (
            <GridOptimizerResultsTable
              activeRunId={relatedCandidateRun.id}
              groupedResults={relatedGroupedResults}
              expandedSymbols={relatedExpandedSymbols}
              expandedTimeframes={relatedExpandedTimeframes}
              paramColumns={relatedParamColumns}
              sortedRowsByTimeframeKey={relatedSortedRowsByTimeframeKey}
              tableSort={tableSort}
              onToggleSort={handleToggleSort}
              onToggleSymbol={() => undefined}
              onToggleTimeframe={() => undefined}
              highlightedResultSignature={highlightedResultSignature}
              onOpenResultInStudio={onOpenResultInStudio}
              onCreateBotFromResult={onCreateBotFromResult}
            />
          ) : null}
        </div>
      ) : null}
    </Panel>
  )

  return resultsPortal ? createPortal(panel, resultsPortal) : panel
}
