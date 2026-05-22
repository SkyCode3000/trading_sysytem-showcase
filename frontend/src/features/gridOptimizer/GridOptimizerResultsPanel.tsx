import { lazy, Suspense, useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import type {
  GridOptimizeRequest,
  GridResult,
  InputSchemaItem,
  OptimizerAdaptiveDiagnostics,
  OptimizerRunSummary,
} from '../../lib/api'
import { useI18n } from '../../i18n'
import { Panel, PanelHeader, PanelTitle } from '../../components/ui/Panel'
import { formatOptimizerResultCount } from './gridOptimizerResultFormatters'
import GridOptimizerAdaptiveSummary from './GridOptimizerAdaptiveSummary'
import GridOptimizerActiveRunState from './GridOptimizerActiveRunState'
import GridOptimizerResultsEmptyState from './GridOptimizerResultsEmptyState'
import GridOptimizerResultsTable from './GridOptimizerResultsTable'
import GridOptimizerRobustnessMap from './GridOptimizerRobustnessMap'
import { canBuildRobustnessCube } from './gridOptimizerRobustnessCubeModel'
import { buildOptimizerResultsScopeLabel } from './gridOptimizerResultsPanelModel'
import {
  buildOptimizerParamColumns,
  getDefaultOptimizerResultsSort,
  groupOptimizerResults,
  sortOptimizerIndexedResults,
  toggleOptimizerResultsSort,
  type OptimizerResultsSortKey,
} from './resultsTree'

type OptimizerResultsView = 'table' | 'robustness' | 'cube'
const GridOptimizerRobustnessCube = lazy(() => import('./GridOptimizerRobustnessCube'))

interface GridOptimizerResultsPanelProps {
  resultsPortal?: HTMLElement | null
  results: GridResult[]
  totalConfigs: number
  evaluatedConfigs?: number | null
  searchExhaustive?: boolean | null
  adaptiveDiagnostics?: OptimizerAdaptiveDiagnostics | null
  executionTime: number
  activeRunId: string | null
  activeRunSummary: OptimizerRunSummary | null
  activeRunSpeed: number | null
  activeRunEtaMs: number | null
  activeRunQueuePosition: number | null
  activeRunRequest: GridOptimizeRequest | null
  activeRunInputSchema: InputSchemaItem[]
  scriptCode?: string | null
  statusClock: number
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
  activeRunSummary,
  activeRunSpeed,
  activeRunEtaMs,
  activeRunQueuePosition,
  activeRunRequest,
  activeRunInputSchema,
  scriptCode,
  statusClock,
  onOpenNewRun,
  onOpenResultInStudio,
  onCreateBotFromResult,
}: GridOptimizerResultsPanelProps) {
  const { t } = useI18n()
  const hasActiveRunState =
    activeRunSummary?.status === 'queued' ||
    activeRunSummary?.status === 'running' ||
    activeRunSummary?.status === 'canceling'
  const shouldShow = results.length > 0 || Boolean(resultsPortal) || hasActiveRunState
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

  if (!shouldShow) return null

  const effectiveEvaluatedConfigs =
    evaluatedConfigs ?? (searchExhaustive === false ? results.length : totalConfigs)
  const resultScopeLabel = buildOptimizerResultsScopeLabel({
    effectiveEvaluatedConfigs,
    resultCount: results.length,
    searchExhaustive,
    t,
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
            ? 'flex-wrap border-b border-border/55 bg-transparent px-4 pb-3 pt-4'
            : 'flex-wrap px-4 py-3'
        }
      >
        <PanelTitle>{resultScopeLabel}</PanelTitle>
        <div className="flex flex-wrap items-center justify-end gap-3">
          <div className="flex items-center gap-3 text-xs text-muted-foreground">
            {paramColumns.length > 0 && (
              <span>
                {t('scan.results.scannedParams', {
                  count: formatOptimizerResultCount(paramColumns.length),
                })}
              </span>
            )}
            {searchExhaustive === false && adaptiveDiagnostics ? (
              <span>
                {t('scan.results.coverage', {
                  value: adaptiveDiagnostics.coverage_pct.toFixed(2),
                })}
              </span>
            ) : null}
            {executionTime > 0 && (
              <span>
                {t('scan.results.durationMs', {
                  value: formatOptimizerResultCount(executionTime),
                })}
              </span>
            )}
          </div>
          {results.length > 0 && (
            <div className="flex rounded-lg border border-border/60 bg-[hsl(var(--surface-soft)/0.2)] p-0.5">
              <button
                type="button"
                onClick={() => setResultsView('table')}
                className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition ${
                  resultsView === 'table'
                    ? 'bg-[hsl(var(--surface-soft)/0.72)] text-foreground shadow-[inset_0_1px_0_hsl(0_0%_100%/0.04)]'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {t('scan.results.view.table')}
              </button>
              {canShowRobustnessMap && (
                <button
                  type="button"
                  onClick={() => setResultsView('robustness')}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition ${
                    resultsView === 'robustness'
                      ? 'bg-[hsl(var(--surface-soft)/0.72)] text-foreground shadow-[inset_0_1px_0_hsl(0_0%_100%/0.04)]'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {t('scan.results.view.robustness')}
                </button>
              )}
              {canShowRobustnessCube && (
                <button
                  type="button"
                  onClick={() => setResultsView('cube')}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition ${
                    resultsView === 'cube'
                      ? 'bg-[hsl(var(--surface-soft)/0.72)] text-foreground shadow-[inset_0_1px_0_hsl(0_0%_100%/0.04)]'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {t('scan.results.view.cube')}
                </button>
              )}
            </div>
          )}
        </div>
      </PanelHeader>

      <GridOptimizerAdaptiveSummary
        adaptiveDiagnostics={adaptiveDiagnostics}
        effectiveEvaluatedConfigs={effectiveEvaluatedConfigs}
        totalConfigs={totalConfigs}
        collapsed={adaptiveSummaryCollapsed}
        onToggleCollapsed={() => setAdaptiveSummaryCollapsed((current) => !current)}
      />

      {results.length > 0 ? (
        resultsView === 'cube' && canShowRobustnessCube ? (
          <div className="flex min-h-0 flex-1 overflow-hidden p-3">
            <Suspense
              fallback={
                <div className="m-3 rounded-[18px] border border-border/65 bg-[hsl(var(--surface-soft)/0.1)] px-4 py-5 text-sm text-muted-foreground">
                  {t('scan.results.loadingCube')}
                </div>
              }
            >
              <GridOptimizerRobustnessCube
                results={results}
                paramColumns={paramColumns}
                onOpenResultInStudio={onOpenResultInStudio}
                onCreateBotFromResult={onCreateBotFromResult}
              />
            </Suspense>
          </div>
        ) : resultsView === 'robustness' && canShowRobustnessMap ? (
          <div className="min-h-0 flex-1 overflow-auto py-3">
            <GridOptimizerRobustnessMap
              results={results}
              paramColumns={paramColumns}
              onOpenResultInStudio={onOpenResultInStudio}
              onCreateBotFromResult={onCreateBotFromResult}
            />
          </div>
        ) : (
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
        )
      ) : hasActiveRunState && activeRunSummary ? (
        <GridOptimizerActiveRunState
          run={activeRunSummary}
          runEtaMs={activeRunEtaMs}
          runQueuePosition={activeRunQueuePosition}
          runSpeed={activeRunSpeed}
          statusClock={statusClock}
        />
      ) : (
        <GridOptimizerResultsEmptyState onOpenNewRun={onOpenNewRun} />
      )}
    </Panel>
  )

  return resultsPortal ? createPortal(panel, resultsPortal) : panel
}
