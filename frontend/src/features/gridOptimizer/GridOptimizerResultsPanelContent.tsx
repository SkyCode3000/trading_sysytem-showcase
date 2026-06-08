import { lazy, Suspense } from 'react'
import type { GridResult, OptimizerRunSummary } from '../../lib/api'
import { useI18n } from '../../i18n'
import GridOptimizerActiveRunState from './GridOptimizerActiveRunState'
import GridOptimizerResultsEmptyState from './GridOptimizerResultsEmptyState'
import GridOptimizerResultsTable from './GridOptimizerResultsTable'
import GridOptimizerRobustnessMap from './GridOptimizerRobustnessMap'
import type { OptimizerResultsView } from './GridOptimizerResultsPanelTypes'
import type {
  OptimizerParamColumn,
  OptimizerResultsSortKey,
  OptimizerResultsSortState,
  OptimizerSymbolGroup,
  OptimizerTimeframeGroup,
} from './resultsTree'

const GridOptimizerRobustnessCube = lazy(() => import('./GridOptimizerRobustnessCube'))

type GridOptimizerResultsPanelContentProps = {
  activeRunId: string | null
  activeRunQueuePosition: number | null
  activeRunSummary: OptimizerRunSummary | null
  activeRunSpeed: number | null
  canShowRobustnessCube: boolean
  canShowRobustnessMap: boolean
  expandedSymbols: Set<string>
  expandedTimeframes: Set<string>
  groupedResults: OptimizerSymbolGroup[]
  hasActiveRunState: boolean
  paramColumns: OptimizerParamColumn[]
  results: GridResult[]
  resultsView: OptimizerResultsView
  runEtaMs: number | null
  sortedRowsByTimeframeKey: Map<string, OptimizerTimeframeGroup['rows']>
  statusClock: number
  tableSort: OptimizerResultsSortState
  onCreateBotFromResult?: (result: GridResult) => void
  onOpenNewRun?: () => void
  onOpenResultInStudio?: (result: GridResult) => void
  onToggleSort: (key: OptimizerResultsSortKey) => void
  onToggleSymbol: (symbol: string, firstTimeframeKey?: string) => void
  onToggleTimeframe: (key: string) => void
}

export default function GridOptimizerResultsPanelContent({
  activeRunId,
  activeRunQueuePosition,
  activeRunSummary,
  activeRunSpeed,
  canShowRobustnessCube,
  canShowRobustnessMap,
  expandedSymbols,
  expandedTimeframes,
  groupedResults,
  hasActiveRunState,
  paramColumns,
  results,
  resultsView,
  runEtaMs,
  sortedRowsByTimeframeKey,
  statusClock,
  tableSort,
  onCreateBotFromResult,
  onOpenNewRun,
  onOpenResultInStudio,
  onToggleSort,
  onToggleSymbol,
  onToggleTimeframe,
}: GridOptimizerResultsPanelContentProps) {
  const { t } = useI18n()

  if (results.length > 0 && resultsView === 'cube' && canShowRobustnessCube) {
    return (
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
    )
  }

  if (results.length > 0 && resultsView === 'robustness' && canShowRobustnessMap) {
    return (
      <div className="min-h-0 flex-1 overflow-auto py-3">
        <GridOptimizerRobustnessMap
          results={results}
          paramColumns={paramColumns}
          onOpenResultInStudio={onOpenResultInStudio}
          onCreateBotFromResult={onCreateBotFromResult}
        />
      </div>
    )
  }

  if (results.length > 0) {
    return (
      <GridOptimizerResultsTable
        activeRunId={activeRunId}
        groupedResults={groupedResults}
        expandedSymbols={expandedSymbols}
        expandedTimeframes={expandedTimeframes}
        paramColumns={paramColumns}
        sortedRowsByTimeframeKey={sortedRowsByTimeframeKey}
        tableSort={tableSort}
        onToggleSort={onToggleSort}
        onToggleSymbol={onToggleSymbol}
        onToggleTimeframe={onToggleTimeframe}
        onOpenResultInStudio={onOpenResultInStudio}
        onCreateBotFromResult={onCreateBotFromResult}
      />
    )
  }

  if (hasActiveRunState && activeRunSummary) {
    return (
      <GridOptimizerActiveRunState
        run={activeRunSummary}
        runEtaMs={runEtaMs}
        runQueuePosition={activeRunQueuePosition}
        runSpeed={activeRunSpeed}
        statusClock={statusClock}
      />
    )
  }

  return <GridOptimizerResultsEmptyState onOpenNewRun={onOpenNewRun} />
}
