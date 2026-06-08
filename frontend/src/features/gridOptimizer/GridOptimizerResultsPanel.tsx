import { createPortal } from 'react-dom'
import { useI18n } from '../../i18n'
import { Panel } from '../../components/ui/Panel'
import GridOptimizerAdaptiveSummary from './GridOptimizerAdaptiveSummary'
import GridOptimizerResultsPanelContent from './GridOptimizerResultsPanelContent'
import GridOptimizerResultsPanelHeader from './GridOptimizerResultsPanelHeader'
import type { GridOptimizerResultsPanelProps } from './GridOptimizerResultsPanelTypes'
import { buildOptimizerResultsScopeLabel } from './gridOptimizerResultsPanelModel'
import { useGridOptimizerResultsPanelState } from './useGridOptimizerResultsPanelState'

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
  const panelState = useGridOptimizerResultsPanelState({
    activeRunId,
    activeRunInputSchema,
    activeRunRequest,
    results,
    scriptCode,
  })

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

  const panel = (
    <Panel
      className={`flex flex-col border-border/70 bg-[hsl(var(--surface-soft)/0.08)] shadow-none ${resultsPortal ? 'h-full min-h-0 rounded-none border-0 bg-transparent shadow-none' : ''}`}
    >
      <GridOptimizerResultsPanelHeader
        adaptiveCoveragePct={adaptiveDiagnostics?.coverage_pct}
        canShowRobustnessCube={panelState.canShowRobustnessCube}
        canShowRobustnessMap={panelState.canShowRobustnessMap}
        executionTime={executionTime}
        hasResults={results.length > 0}
        isPortalLayout={Boolean(resultsPortal)}
        paramColumnCount={panelState.paramColumns.length}
        resultScopeLabel={resultScopeLabel}
        resultsView={panelState.resultsView}
        searchExhaustive={searchExhaustive}
        onChangeResultsView={panelState.setResultsView}
      />

      <GridOptimizerAdaptiveSummary
        adaptiveDiagnostics={adaptiveDiagnostics}
        effectiveEvaluatedConfigs={effectiveEvaluatedConfigs}
        totalConfigs={totalConfigs}
        collapsed={panelState.adaptiveSummaryCollapsed}
        onToggleCollapsed={() => panelState.setAdaptiveSummaryCollapsed((current) => !current)}
      />

      <GridOptimizerResultsPanelContent
        activeRunId={activeRunId}
        activeRunQueuePosition={activeRunQueuePosition}
        activeRunSummary={activeRunSummary}
        activeRunSpeed={activeRunSpeed}
        canShowRobustnessCube={panelState.canShowRobustnessCube}
        canShowRobustnessMap={panelState.canShowRobustnessMap}
        expandedSymbols={panelState.expandedSymbols}
        expandedTimeframes={panelState.expandedTimeframes}
        groupedResults={panelState.groupedResults}
        hasActiveRunState={hasActiveRunState}
        paramColumns={panelState.paramColumns}
        results={results}
        resultsView={panelState.resultsView}
        runEtaMs={activeRunEtaMs}
        sortedRowsByTimeframeKey={panelState.sortedRowsByTimeframeKey}
        statusClock={statusClock}
        tableSort={panelState.tableSort}
        onCreateBotFromResult={onCreateBotFromResult}
        onOpenNewRun={onOpenNewRun}
        onOpenResultInStudio={onOpenResultInStudio}
        onToggleSort={panelState.handleToggleSort}
        onToggleSymbol={panelState.toggleSymbol}
        onToggleTimeframe={panelState.toggleTimeframe}
      />
    </Panel>
  )

  return resultsPortal ? createPortal(panel, resultsPortal) : panel
}
