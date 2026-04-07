import { createPortal } from 'react-dom'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { CalendarClock, Plus } from 'lucide-react'
import { shallow } from 'zustand/shallow'
import { api, GridResult, type GridOptimizeRequest, type OptimizerRunSummary, type OptimizerSchedule } from '../lib/api'
import { runBacktest } from '../lib/backtestRunner'
import { useAppStore } from '../store/appStore'
import { useAppEventsStore } from '../store/appEventsStore'
import { useBotDraftStore } from '../store/botDraftStore'
import DeleteRunModal from './DeleteRunModal'
import GridOptimizerHistoryPanel from './gridOptimizer/GridOptimizerHistoryPanel'
import GridOptimizerResultsPanel from './gridOptimizer/GridOptimizerResultsPanel'
import GridOptimizerBuilderPanel from './gridOptimizer/GridOptimizerBuilderPanel'
import GridOptimizerSchedulesPanel from './gridOptimizer/GridOptimizerSchedulesPanel'
import GridOptimizerSidebar from './gridOptimizer/GridOptimizerSidebar'
import DateTimePicker from './gridOptimizer/DateTimePicker'
import Button from './ui/Button'
import useGridOptimizerController from './gridOptimizer/useGridOptimizerController'
import useGridOptimizerPresets from './gridOptimizer/useGridOptimizerPresets'
import useGridOptimizerSchedules from './gridOptimizer/useGridOptimizerSchedules'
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
  formatScheduleLookbackLabel,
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
  const [pendingRequestDraft, setPendingRequestDraft] = useState<{
    strategyId: string
    request: GridOptimizeRequest
  } | null>(null)
  const [repeatingRunId, setRepeatingRunId] = useState<string | null>(null)
  const [sidebarTab, setSidebarTab] = useState<'runs' | 'schedules'>('runs')
  const [contentView, setContentView] = useState<'results' | 'builder'>('results')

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
    selectedSymbols: selection.selectedSymbols,
    setSelectedSymbols: selection.setSelectedSymbols,
    selectedTimeframes: selection.selectedTimeframes,
    setSelectedTimeframes: selection.setSelectedTimeframes,
    rangeFrom: selection.rangeFrom,
    setRangeFrom: selection.setRangeFrom,
    rangeTo: selection.rangeTo,
    setRangeTo: selection.setRangeTo,
    optimizerMode: selection.optimizerMode,
    setOptimizerMode: selection.setOptimizerMode,
    scheduleLookbackAmount: selection.scheduleLookbackAmount,
    setScheduleLookbackAmount: selection.setScheduleLookbackAmount,
    scheduleLookbackUnit: selection.scheduleLookbackUnit,
    setScheduleLookbackUnit: selection.setScheduleLookbackUnit,
    execMode: selection.execMode,
    setExecMode: (value) => selection.setExecMode(value as typeof selection.execMode),
    topK: selection.topK,
    setTopK: selection.setTopK,
    sortBy: selection.sortBy,
    setSortBy: selection.setSortBy,
  })
  const schedules = useGridOptimizerSchedules({
    selectedStrategy: selection.selectedStrategy,
    selectedSymbols: selection.selectedSymbols,
    selectedTimeframes: selection.selectedTimeframes,
    execMode: selection.execMode,
    topK: selection.topK,
    sortBy: selection.sortBy,
    preparedOptimizerOverrides: controller.preparedOptimizerOverrides,
    scheduleName: selection.scheduleName,
    scheduleEnabled: selection.scheduleEnabled,
    scheduleTimezone: selection.scheduleTimezone,
    scheduleCadenceKind: selection.scheduleCadenceKind,
    scheduleIntervalMinutes: selection.scheduleIntervalMinutes,
    scheduleTimeOfDay: selection.scheduleTimeOfDay,
    scheduleWeekdays: selection.scheduleWeekdays,
    scheduleLookbackAmount: selection.scheduleLookbackAmount,
    scheduleLookbackUnit: selection.scheduleLookbackUnit,
    editingScheduleId: selection.editingScheduleId,
    setEditingScheduleId: selection.setEditingScheduleId,
    setError: controller.setError,
    lastOptimizerUpdate,
  })
  const clearPresetSelection = presets.clearPresetSelection
  const applyRunDraft = selection.applyRunDraft
  const setRunModalOpen = selection.setIsRunModalOpen
  const prepareNewRun = controller.prepareNewRun
  const setOptimizerError = controller.setError
  const replaceParamOverrides = controller.replaceParamOverrides

  useEffect(() => {
    if (!pendingRequestDraft) return
    if (selection.selectedStrategyId !== pendingRequestDraft.strategyId) return
    if (controller.isLoadingInputs) return

    clearPresetSelection()
    replaceParamOverrides(
      buildParamOverridesFromRequest(
        controller.inputSchema,
        pendingRequestDraft.request.param_overrides
      )
    )
    setPendingRequestDraft(null)
  }, [
    controller.inputSchema,
    controller.isLoadingInputs,
    clearPresetSelection,
    pendingRequestDraft,
    replaceParamOverrides,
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
          selection.optimizerMode === 'schedule'
            ? formatScheduleLookbackLabel({
                amount: selection.scheduleLookbackAmount,
                unit: selection.scheduleLookbackUnit,
              }) || 'Relative to now'
            : selection.rangeFrom && selection.rangeTo
              ? `${formatDateTimeDisplay(selection.rangeFrom)} - ${formatDateTimeDisplay(selection.rangeTo)}`
              : 'Open range',
      },
    ],
    [
      controller.estimatedPresetCount,
      controller.estimatedTotalJobs,
      controller.preparedOptimizerOverrides.enabled.length,
      selection.optimizerMode,
      selection.rangeFrom,
      selection.rangeTo,
      selection.scheduleLookbackAmount,
      selection.scheduleLookbackUnit,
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
        selection.resetScheduleDraft('manual')
        setPendingRequestDraft({
          strategyId: matchingStrategy.id,
          request: detail.request,
        })
        setContentView('builder')
        setRunModalOpen(true)
      } catch (err) {
        setOptimizerError(err instanceof Error ? err.message : 'Failed to prepare repeated optimizer run')
      } finally {
        setRepeatingRunId(null)
      }
    },
    [
      applyRunDraft,
      clearPresetSelection,
      prepareNewRun,
      selection,
      setOptimizerError,
      setRunModalOpen,
      strategies,
    ]
  )

  const handleEditSchedule = useCallback(
    (schedule: OptimizerSchedule) => {
      prepareNewRun()
      clearPresetSelection()
      applyRunDraft({
        strategyId: schedule.strategy_id,
        request: schedule.request,
      })
      selection.applyScheduleDraft(schedule)
      setPendingRequestDraft({
        strategyId: schedule.strategy_id,
        request: schedule.request,
      })
      setSidebarTab('schedules')
      setContentView('builder')
      setRunModalOpen(true)
    },
    [applyRunDraft, clearPresetSelection, prepareNewRun, selection, setRunModalOpen]
  )

  const handleOpenNewRun = useCallback(() => {
    setPendingRequestDraft(null)
    prepareNewRun()
    clearPresetSelection()
    selection.resetScheduleDraft('manual')
    setSidebarTab('runs')
    setContentView('builder')
    setRunModalOpen(true)
  }, [clearPresetSelection, prepareNewRun, selection, setRunModalOpen])

  const handleOpenNewSchedule = useCallback(() => {
    setPendingRequestDraft(null)
    prepareNewRun()
    clearPresetSelection()
    selection.resetScheduleDraft('schedule')
    setSidebarTab('schedules')
    setContentView('builder')
    setRunModalOpen(true)
  }, [clearPresetSelection, prepareNewRun, selection, setRunModalOpen])

  const activeScheduleRunById = useMemo(() => {
    const next = new Map<string, OptimizerRunSummary>()
    const ordered = [...controller.runHistory].sort((lhs, rhs) => {
      const lhsTs = lhs.started_at ?? lhs.queued_at ?? lhs.created_at
      const rhsTs = rhs.started_at ?? rhs.queued_at ?? rhs.created_at
      return rhsTs - lhsTs
    })

    for (const run of ordered) {
      if (!run.schedule_id) continue
      if (run.status !== 'queued' && run.status !== 'running' && run.status !== 'canceling') {
        continue
      }
      if (!next.has(run.schedule_id)) {
        next.set(run.schedule_id, run)
      }
    }

    return next
  }, [controller.runHistory])

  const closeRunModal = useCallback(() => {
    setPendingRequestDraft(null)
    if (embedded) {
      selection.setIsRunModalOpen(false)
      setContentView('results')
      return
    }
    onCloseProp?.()
  }, [embedded, onCloseProp, selection])

  const handleSaveScheduleAndClose = useCallback(async () => {
    const saved = await schedules.handleSaveSchedule()
    if (!saved) return
    if (embedded) {
      setSidebarTab('schedules')
      setContentView('results')
    }
    closeRunModal()
  }, [closeRunModal, embedded, schedules])

  const handleRunFromBuilder = useCallback(async () => {
    const success = await controller.handleRun()
    if (success) {
      setSidebarTab('runs')
      setContentView('results')
    }
  }, [controller, setSidebarTab])

  const handleSelectRunFromHistory = useCallback(
    async (runId: string) => {
      setContentView('results')
      await controller.handleSelectRun(runId)
    },
    [controller]
  )

  const runBuilderNode = (
    <GridOptimizerBuilderPanel
      open={embedded ? contentView === 'builder' : !embedded || selection.isRunModalOpen}
      onClose={closeRunModal}
      presentation={embedded ? 'panel' : 'modal'}
      showCloseButton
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
      optimizerMode={selection.optimizerMode}
      setOptimizerMode={selection.setOptimizerMode}
      editingScheduleId={selection.editingScheduleId}
      scheduleName={selection.scheduleName}
      setScheduleName={selection.setScheduleName}
      scheduleEnabled={selection.scheduleEnabled}
      setScheduleEnabled={selection.setScheduleEnabled}
      scheduleTimezone={selection.scheduleTimezone}
      scheduleCadenceKind={selection.scheduleCadenceKind}
      setScheduleCadenceKind={selection.setScheduleCadenceKind}
      scheduleIntervalMinutes={selection.scheduleIntervalMinutes}
      setScheduleIntervalMinutes={selection.setScheduleIntervalMinutes}
      scheduleTimeOfDay={selection.scheduleTimeOfDay}
      setScheduleTimeOfDay={selection.setScheduleTimeOfDay}
      scheduleWeekdays={selection.scheduleWeekdays}
      toggleScheduleWeekday={selection.toggleScheduleWeekday}
      scheduleLookbackAmount={selection.scheduleLookbackAmount}
      setScheduleLookbackAmount={selection.setScheduleLookbackAmount}
      scheduleLookbackUnit={selection.scheduleLookbackUnit}
      setScheduleLookbackUnit={selection.setScheduleLookbackUnit}
      handleSaveSchedule={handleSaveScheduleAndClose}
      isSavingSchedule={schedules.isSavingSchedule}
      scheduleError={schedules.scheduleError}
      runStatus={controller.isRunning ? controller.runStatus : null}
      handleRun={handleRunFromBuilder}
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

  const builderNode =
    embedded && contentView === 'builder'
      ? resultsPortal
        ? createPortal(runBuilderNode, resultsPortal)
        : runBuilderNode
      : null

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
    <GridOptimizerSidebar
      historyPortal={historyPortal}
      activeTab={sidebarTab}
      onChangeTab={setSidebarTab}
      actions={
        <div className="grid grid-cols-2 gap-2 rounded-[18px] border border-border/70 bg-[hsl(var(--surface-soft)/0.32)] p-2">
          <Button
            type="button"
            variant={sidebarTab === 'runs' && contentView === 'builder' ? 'secondary' : 'ghost'}
            size="sm"
            onClick={handleOpenNewRun}
            className="min-h-10 rounded-[14px] justify-center"
          >
            <Plus size={14} />
            New Run
          </Button>
          <Button
            type="button"
            variant={sidebarTab === 'schedules' && contentView === 'builder' ? 'secondary' : 'ghost'}
            size="sm"
            onClick={handleOpenNewSchedule}
            className="min-h-10 rounded-[14px] justify-center"
          >
            <CalendarClock size={14} />
            New Schedule
          </Button>
        </div>
      }
    >
      {sidebarTab === 'runs' ? (
        <GridOptimizerHistoryPanel
          runHistory={controller.runHistory}
          isLoadingRuns={controller.isLoadingRuns}
          activeRunId={controller.activeRunId}
          statusClock={controller.statusClock}
          queueTimingByRunId={controller.queueTimingByRunId}
          onSelectRun={handleSelectRunFromHistory}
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
          error={controller.error}
          runError={controller.runError}
        />
      ) : (
        <GridOptimizerSchedulesPanel
          schedules={schedules.schedules}
          isLoadingSchedules={schedules.isLoadingSchedules}
          runningScheduleId={schedules.runningScheduleId}
          activeScheduleRunById={activeScheduleRunById}
          onEditSchedule={handleEditSchedule}
          onToggleEnabled={(schedule) => void schedules.handleToggleEnabled(schedule)}
          onRunNow={(schedule) => void schedules.handleRunScheduleNow(schedule)}
          onDeleteSchedule={(schedule) => void schedules.handleDeleteSchedule(schedule)}
          formatListLabel={formatListLabel}
          formatDateRangeLabel={formatDateRangeLabel}
          formatPresetCount={formatPresetCount}
          formatDurationMs={formatDurationMs}
        />
      )}
    </GridOptimizerSidebar>
  )

  if (!embedded) {
    return (
      <>
        {runBuilderNode}
        {resultsNode}
        {historyNode}
      </>
    )
  }

  return (
    <div className="flex h-full min-h-0 flex-col gap-4">
      {contentView === 'builder' ? builderNode : resultsNode}
      {historyNode}
      <DeleteRunModal
        deleteCandidate={controller.deleteCandidate}
        isDeletingRun={controller.isDeletingRun}
        onClose={() => controller.setDeleteCandidate(null)}
        onDelete={() => void controller.handleDeleteRun()}
      />
    </div>
  )
}
