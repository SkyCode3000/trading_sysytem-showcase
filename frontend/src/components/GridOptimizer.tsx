import { useCallback, useEffect, useMemo, useState } from 'react'
import { shallow } from 'zustand/shallow'
import {
  api,
  GridResult,
  type OptimizerRunDetailResponse,
  type OptimizerRunSummary,
} from '../lib/api'
import { runBacktest } from '../lib/backtestRunner'
import { useAppStore } from '../store/appStore'
import { useAppEventsStore } from '../store/appEventsStore'
import { useBotDraftStore } from '../store/botDraftStore'
import DeleteRunModal from './DeleteRunModal'
import GridOptimizerHistoryPanel from './gridOptimizer/GridOptimizerHistoryPanel'
import GridOptimizerResultsPanel from './gridOptimizer/GridOptimizerResultsPanel'
import GridOptimizerRunModal from './gridOptimizer/GridOptimizerRunModal'
import DateTimePicker from './gridOptimizer/DateTimePicker'
import useGridOptimizerController from './gridOptimizer/useGridOptimizerController'
import useGridOptimizerPresets from './gridOptimizer/useGridOptimizerPresets'
import useGridOptimizerSelectionMenus from './gridOptimizer/useGridOptimizerSelectionMenus'
import useStrategyCompileStatus from './strategyCompile/useStrategyCompileStatus'
import {
  SORT_OPTIONS,
  buildSelectOptions,
  computeRunProgressValue,
  estimateRunSpeed,
  estimateRunningEtaMs,
  formatDateRangeLabel,
  formatDateTimeDisplay,
  formatDurationMs,
  formatListLabel,
  formatPresetCount,
  formatSignedMetric,
  isBooleanInputType,
  optionLabel,
  optionValueKey,
  buildParamOverridesFromRequest,
} from './gridOptimizer/utils'

interface GridOptimizerProps {
  onClose?: () => void
  embedded?: boolean
  onSelectResult?: (result: GridResult) => void
  onOpenStudio?: () => void
  onCreateBot?: () => void
  resultsPortal?: HTMLElement | null
  historyPortal?: HTMLElement | null
}

export default function GridOptimizer({
  onClose: onCloseProp,
  embedded,
  onSelectResult,
  onOpenStudio,
  onCreateBot,
  resultsPortal,
  historyPortal,
}: GridOptimizerProps) {
  const {
    strategies,
    currentStrategy,
    setCurrentStrategy,
    setCode,
    setSymbol,
    setTimeframe,
    setInputValues,
  } = useAppStore(
    (state) => ({
      strategies: state.strategies,
      currentStrategy: state.currentStrategy,
      setCurrentStrategy: state.setCurrentStrategy,
      setCode: state.setCode,
      setSymbol: state.setSymbol,
      setTimeframe: state.setTimeframe,
      setInputValues: state.setInputValues,
    }),
    shallow
  )
  const setBotDraft = useBotDraftStore((state) => state.setDraft)
  const { optimizerRuns, lastOptimizerUpdate } = useAppEventsStore(
    (state) => ({
      optimizerRuns: state.optimizerRuns,
      lastOptimizerUpdate: state.lastOptimizerUpdate,
    }),
    shallow
  )
  const [repeatDraft, setRepeatDraft] = useState<{
    strategyId: string
    detail: OptimizerRunDetailResponse
  } | null>(null)
  const [repeatingRunId, setRepeatingRunId] = useState<string | null>(null)

  const selection = useGridOptimizerSelectionMenus({
    strategies,
    currentStrategy,
  })
  const compileStatus = useStrategyCompileStatus(selection.selectedStrategy)
  const {
    execMode,
    execModeTouched,
    setExecModeAuto,
  } = selection

  const controller = useGridOptimizerController({
    selectedStrategy: selection.selectedStrategy,
    selectedSymbols: selection.selectedSymbols,
    selectedTimeframes: selection.selectedTimeframes,
    rangeFrom: selection.rangeFrom,
    setRangeFrom: selection.setRangeFrom,
    rangeTo: selection.rangeTo,
    setRangeTo: selection.setRangeTo,
    execMode,
    setExecMode: setExecModeAuto,
    topK: selection.topK,
    sortBy: selection.sortBy,
    setIsRunModalOpen: selection.setIsRunModalOpen,
    optimizerRuns,
    lastOptimizerUpdate,
    strategyCompileStatus: compileStatus.status,
    isStrategyCompileLoading: compileStatus.isLoading,
    strategyCompileError: compileStatus.error,
  })
  const presets = useGridOptimizerPresets({
    selectedStrategy: selection.selectedStrategy,
    inputSchema: controller.inputSchema,
    paramOverrides: controller.paramOverrides,
    replaceParamOverrides: controller.replaceParamOverrides,
    resetParamOverrides: controller.resetParamOverrides,
  })
  const clearPresetSelection = presets.clearPresetSelection
  const applyRunDraft = selection.applyRunDraft
  const setRunModalOpen = selection.setIsRunModalOpen
  const prepareNewRun = controller.prepareNewRun
  const setOptimizerError = controller.setError
  const replaceParamOverrides = controller.replaceParamOverrides

  useEffect(() => {
    if (!repeatDraft) return
    if (selection.selectedStrategyId !== repeatDraft.strategyId) return
    if (controller.isLoadingInputs) return

    clearPresetSelection()
    replaceParamOverrides(
      buildParamOverridesFromRequest(
        controller.inputSchema,
        repeatDraft.detail.request.param_overrides
      )
    )
    setRepeatDraft(null)
  }, [
    controller.inputSchema,
    controller.isLoadingInputs,
    clearPresetSelection,
    replaceParamOverrides,
    repeatDraft,
    selection.selectedStrategyId,
  ])

  useEffect(() => {
    if (execModeTouched) return
    const preferredMode = controller.gpuModeStatus.disabled ? 'cpu' : 'gpu_fast'
    if (execMode !== preferredMode) {
      setExecModeAuto(preferredMode)
    }
  }, [controller.gpuModeStatus.disabled, execMode, execModeTouched, setExecModeAuto])

  const scopeSummaryRows = useMemo(
    () => [
      { label: 'Strategy', value: selection.selectedStrategy?.name ?? 'Not selected' },
      {
        label: 'Scope',
        value: `${selection.selectedSymbols.length} symbols / ${selection.selectedTimeframes.length} timeframes`,
      },
      {
        label: 'Parameters',
        value: `${controller.preparedOptimizerOverrides.enabled.length} active`,
        description: `${formatPresetCount(controller.estimatedPresetCount)} preset combinations`,
      },
      {
        label: 'Total jobs',
        value: formatPresetCount(controller.estimatedTotalJobs),
        description: 'across symbols/timeframes',
      },
      {
        label: 'Date range',
        value:
          selection.rangeFrom && selection.rangeTo
            ? `${formatDateTimeDisplay(selection.rangeFrom)} - ${formatDateTimeDisplay(selection.rangeTo)}`
            : 'Open range',
      },
    ],
    [
      controller.estimatedPresetCount,
      controller.estimatedTotalJobs,
      controller.preparedOptimizerOverrides.enabled.length,
      selection.rangeFrom,
      selection.rangeTo,
      selection.selectedStrategy,
      selection.selectedSymbols.length,
      selection.selectedTimeframes.length,
    ]
  )

  const optimizerSpaceTopContributors = useMemo(
    () =>
      controller.optimizerSpaceEstimate.topDimensions
        .map((item) => `${item.label}: ${formatPresetCount(item.count)}`)
        .join(' | '),
    [controller.optimizerSpaceEstimate.topDimensions]
  )

  const isRunBlockedByPreflight =
    controller.preparedOptimizerOverrides.invalidReasons.length > 0 ||
    controller.optimizerSpaceEstimate.exceedsBackendLimit

  const handleBacktestResult = useCallback(
    (result: GridResult) => {
      onSelectResult?.(result)
    },
    [onSelectResult]
  )

  const handleOpenResultInStudio = useCallback(
    (result: GridResult) => {
      const strategy = selection.selectedStrategy
      if (!strategy) return
      setCurrentStrategy(strategy as typeof currentStrategy)
      setCode(strategy.code)
      setInputValues(result.inputs)
      setSymbol(result.symbol)
      setTimeframe(result.timeframe)
      void runBacktest({
        symbol: result.symbol,
        timeframe: result.timeframe,
        inputs: result.inputs,
        code: strategy.code,
        historyScope: 'loaded',
        range: controller.activeRunRequest?.range ?? undefined,
      })
      onOpenStudio?.()
    },
    [
      controller.activeRunRequest?.range,
      onOpenStudio,
      selection.selectedStrategy,
      setCode,
      setCurrentStrategy,
      setInputValues,
      setSymbol,
      setTimeframe,
    ]
  )

  const handleCreateBotFromResult = useCallback(
    (result: GridResult) => {
      const strategy = selection.selectedStrategy
      if (!strategy) return
      setBotDraft({
        strategyId: strategy.id,
        symbol: result.symbol,
        timeframe: result.timeframe,
        inputs: result.inputs,
      })
      onCreateBot?.()
    },
    [onCreateBot, selection.selectedStrategy, setBotDraft]
  )

  const handleRepeatRun = useCallback(
    async (run: OptimizerRunSummary) => {
      setRepeatingRunId(run.id)
      prepareNewRun()
      try {
        const detail = await api.optimizerGet(run.id)
        const matchingStrategy =
          strategies.find((strategy) => strategy.code === detail.request.code) ??
          (detail.name ? strategies.find((strategy) => strategy.name === detail.name) : undefined)

        if (!matchingStrategy) {
          throw new Error(
            'Could not match this run to a saved strategy. Keep the original strategy saved before repeating it.'
          )
        }

        applyRunDraft({
          strategyId: matchingStrategy.id,
          request: detail.request,
        })
        clearPresetSelection()
        setRepeatDraft({
          strategyId: matchingStrategy.id,
          detail,
        })
        setRunModalOpen(true)
      } catch (err) {
        setOptimizerError(err instanceof Error ? err.message : 'Failed to prepare repeated optimizer run')
      } finally {
        setRepeatingRunId(null)
      }
    },
    [applyRunDraft, clearPresetSelection, prepareNewRun, setOptimizerError, setRunModalOpen, strategies]
  )

  const runModalNode = (
    <GridOptimizerRunModal
      open={!embedded || selection.isRunModalOpen}
      onClose={() => {
        setRepeatDraft(null)
        if (embedded) selection.setIsRunModalOpen(false)
        else onCloseProp?.()
      }}
      strategies={strategies}
      selectedStrategyId={selection.selectedStrategyId}
      selectedStrategy={selection.selectedStrategy}
      setSelectedStrategyId={selection.setSelectedStrategyId}
      scopeSummaryRows={scopeSummaryRows}
      optimizerSpaceEstimate={controller.optimizerSpaceEstimate}
      optimizerSpaceTopContributors={optimizerSpaceTopContributors}
      preparedOptimizerOverrides={controller.preparedOptimizerOverrides}
      selectedSymbols={selection.selectedSymbols}
      availableSymbols={selection.availableSymbols}
      showSymbolModal={selection.showSymbolModal}
      setShowSymbolModal={selection.setShowSymbolModal}
      symbolDraft={selection.symbolDraft}
      handleSelectAllSymbols={selection.handleSelectAllSymbols}
      handleClearSymbols={selection.handleClearSymbols}
      toggleDraftSymbol={selection.toggleDraftSymbol}
      handleConfirmSymbols={selection.handleConfirmSymbols}
      selectedTimeframes={selection.selectedTimeframes}
      availableTimeframes={selection.availableTimeframes}
      setSelectedTimeframes={selection.setSelectedTimeframes}
      toggleTimeframe={selection.toggleTimeframe}
      rangeFrom={selection.rangeFrom}
      setRangeFrom={selection.setRangeFrom}
      rangeTo={selection.rangeTo}
      setRangeTo={selection.setRangeTo}
      showParams={selection.showParams}
      setShowParams={selection.setShowParams}
      isLoadingInputs={controller.isLoadingInputs}
      inputSchema={controller.inputSchema}
      paramOverrides={controller.paramOverrides}
      presets={presets.presets}
      selectedPresetId={presets.selectedPresetId}
      presetName={presets.presetName}
      setPresetName={presets.setPresetName}
      isLoadingPresets={presets.isLoadingPresets}
      isSavingPreset={presets.isSavingPreset}
      isDeletingPreset={presets.isDeletingPreset}
      presetError={presets.presetError}
      handleSelectPreset={presets.handleSelectPreset}
      handleStartNewGrid={presets.handleStartNewGrid}
      handleSavePreset={presets.handleSavePreset}
      handleDeletePreset={presets.handleDeletePreset}
      setParamEnabled={controller.setParamEnabled}
      updateNumericOverride={controller.updateNumericOverride}
      toggleSelectOption={controller.toggleSelectOption}
      execModes={controller.execModes}
      execMode={selection.execMode}
      setExecMode={selection.setExecMode}
      gpuModeStatus={controller.gpuModeStatus}
      topK={selection.topK}
      setTopK={selection.setTopK}
      sortBy={selection.sortBy}
      setSortBy={selection.setSortBy}
      runStatus={controller.isRunning ? controller.runStatus : null}
      handleRun={controller.handleRun}
      isRunning={controller.isRunning}
      isRunBlockedByPreflight={isRunBlockedByPreflight}
      handleCancel={() => void controller.handleCancel()}
      error={controller.error}
      runError={controller.isRunning ? controller.runError : null}
      strategyMenu={{
        open: selection.strategyMenuOpen,
        setOpen: selection.setStrategyMenuOpen,
        style: selection.strategyMenuStyle,
        containerRef: selection.strategyMenuRef,
        triggerRef: selection.strategyMenuTriggerRef,
        popoverRef: selection.strategyMenuPopoverRef,
      }}
      modeMenu={{
        open: selection.modeMenuOpen,
        setOpen: selection.setModeMenuOpen,
        style: selection.modeMenuStyle,
        containerRef: selection.modeMenuRef,
        triggerRef: selection.modeMenuTriggerRef,
        popoverRef: selection.modeMenuPopoverRef,
      }}
      sortMenu={{
        open: selection.sortMenuOpen,
        setOpen: selection.setSortMenuOpen,
        style: selection.sortMenuStyle,
        containerRef: selection.sortMenuRef,
        triggerRef: selection.sortMenuTriggerRef,
        popoverRef: selection.sortMenuPopoverRef,
      }}
      DateTimePicker={DateTimePicker}
      formatPresetCount={formatPresetCount}
      buildSelectOptions={buildSelectOptions}
      isBooleanInputType={isBooleanInputType}
      optionValueKey={optionValueKey}
      optionLabel={optionLabel}
      sortOptions={SORT_OPTIONS}
    />
  )

  const resultsNode = (
    <GridOptimizerResultsPanel
      resultsPortal={resultsPortal}
      results={controller.results}
      totalConfigs={controller.totalConfigs}
      executionTime={controller.executionTime}
      activeRunId={controller.activeRunId}
      activeRunRequest={controller.activeRunRequest}
      activeRunInputSchema={controller.activeRunInputSchema}
      strategyCode={controller.activeRunRequest?.code ?? selection.selectedStrategy?.code ?? null}
      onBacktestResult={handleBacktestResult}
      onOpenResultInStudio={handleOpenResultInStudio}
      onCreateBotFromResult={handleCreateBotFromResult}
    />
  )

  const historyNode = (
    <GridOptimizerHistoryPanel
      historyPortal={historyPortal}
      runHistory={controller.runHistory}
      isLoadingRuns={controller.isLoadingRuns}
      activeRunId={controller.activeRunId}
      statusClock={controller.statusClock}
      queueTimingByRunId={controller.queueTimingByRunId}
      onSelectRun={controller.handleSelectRun}
      onCancelRun={(runId) => {
        controller.setActiveRunId(runId)
        void controller.handleCancel(runId)
      }}
      onDeleteRun={controller.setDeleteCandidate}
      onRepeatRun={handleRepeatRun}
      repeatingRunId={repeatingRunId}
      computeRunProgressValue={computeRunProgressValue}
      estimateRunSpeed={estimateRunSpeed}
      estimateRunningEtaMs={estimateRunningEtaMs}
      formatListLabel={formatListLabel}
      formatDateRangeLabel={formatDateRangeLabel}
      formatPresetCount={formatPresetCount}
      formatDurationMs={formatDurationMs}
      formatSignedMetric={formatSignedMetric}
      onOpenNewRun={() => {
        setRepeatDraft(null)
        prepareNewRun()
        clearPresetSelection()
        setRunModalOpen(true)
      }}
      error={controller.error}
      runError={controller.runError}
    />
  )

  if (!embedded) {
    return (
      <>
        {runModalNode}
        {resultsNode}
        {historyNode}
      </>
    )
  }

  return (
    <div className="flex h-full min-h-0 flex-col gap-4">
      {resultsNode}
      {historyNode}
      {runModalNode}
      <DeleteRunModal
        deleteCandidate={controller.deleteCandidate}
        isDeletingRun={controller.isDeletingRun}
        onClose={() => controller.setDeleteCandidate(null)}
        onDelete={() => void controller.handleDeleteRun()}
      />
    </div>
  )
}
