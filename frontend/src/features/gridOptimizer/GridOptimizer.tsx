import { createPortal } from 'react-dom'
import { useEffect, useMemo } from 'react'
import { shallow } from 'zustand/shallow'
import { useAppStore } from '../../store/appStore'
import { useAppEventsStore } from '../../store/appEventsStore'
import { useBotDraftStore } from '../../store/botDraftStore'
import GridOptimizerResultsPanel from './GridOptimizerResultsPanel'
import GridOptimizerBuilderHost from './GridOptimizerBuilderHost'
import GridOptimizerDeleteDialogs from './GridOptimizerDeleteDialogs'
import GridOptimizerSidebarHost from './GridOptimizerSidebarHost'
import useGridOptimizerController from './useGridOptimizerController'
import useGridOptimizerPresets from './useGridOptimizerPresets'
import useGridOptimizerResultActions from './useGridOptimizerResultActions'
import useGridOptimizerSchedules from './useGridOptimizerSchedules'
import useGridOptimizerSelectionMenus from './useGridOptimizerSelectionMenus'
import useGridOptimizerDraftActions from './useGridOptimizerDraftActions'
import useGridOptimizerShellState, {
  useGridOptimizerShellActions,
} from './useGridOptimizerShellState'
import useScriptCompileStatus from '../../components/scriptCompile/useScriptCompileStatus'
import {
  buildGridOptimizerScopeSummaryRows,
  formatOptimizerSpaceTopContributors,
} from './gridOptimizerSummaryModel'

interface GridOptimizerProps {
  onClose?: () => void
  embedded?: boolean
  initialScriptId?: string | null
  onOpenStudio?: () => void
  onCreateBot?: () => void
  resultsPortal?: HTMLElement | null
  historyPortal?: HTMLElement | null
}

export default function GridOptimizer({
  onClose: onCloseProp,
  embedded,
  initialScriptId,
  onOpenStudio,
  onCreateBot,
  resultsPortal,
  historyPortal,
}: GridOptimizerProps) {
  const {
    scripts,
    setCurrentScript,
    setCode,
    setSymbol,
    setTimeframe,
    setInputValues,
  } = useAppStore(
    (state) => ({
      scripts: state.scripts,
      setCurrentScript: state.setCurrentScript,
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

  const selection = useGridOptimizerSelectionMenus({
    initialScriptId,
    scripts,
  })
  const compileStatus = useScriptCompileStatus(selection.selectedScript, { autoQueue: false })
  const {
    execMode,
    execModeTouched,
    setExecModeAuto,
  } = selection

  const controller = useGridOptimizerController({
    selectedScript: selection.selectedScript,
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
    adaptiveQuality: selection.adaptiveQuality,
    setIsRunModalOpen: selection.setIsRunModalOpen,
    optimizerRuns,
    lastOptimizerUpdate,
    scriptCompileStatus: compileStatus.status,
    isScriptCompileLoading: compileStatus.isLoading,
    scriptCompileError: compileStatus.error,
  })
  const presets = useGridOptimizerPresets({
    selectedScript: selection.selectedScript,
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
    selectedScript: selection.selectedScript,
    selectedSymbols: selection.selectedSymbols,
    selectedTimeframes: selection.selectedTimeframes,
    execMode: selection.execMode,
    adaptiveQuality: selection.adaptiveQuality,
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
  const shell = useGridOptimizerShellState({
    runHistory: controller.runHistory,
  })
  const {
    repeatingRunId,
    clearPendingRequestDraft,
    handleRepeatRun,
    handleEditSchedule,
    handleOpenNewRun,
    handleOpenNewSchedule,
  } = useGridOptimizerDraftActions({
    scripts,
    selection,
    controller,
    presets,
    setContentView: shell.setContentView,
    setSidebarTab: shell.setSidebarTab,
  })
  const {
    closeRunModal,
    handleRunFromBuilder,
    handleSaveScheduleAndClose,
    handleSelectRunFromHistory,
  } = useGridOptimizerShellActions({
    clearPendingRequestDraft,
    controller,
    embedded,
    onClose: onCloseProp,
    schedules,
    selection,
    setContentView: shell.setContentView,
    setSidebarTab: shell.setSidebarTab,
  })

  useEffect(() => {
    if (execModeTouched) return
    const preferredMode = 'cpu_adaptive'
    if (execMode !== preferredMode) {
      setExecModeAuto(preferredMode)
    }
  }, [execMode, execModeTouched, setExecModeAuto])

  const scopeSummaryRows = useMemo(
    () =>
      buildGridOptimizerScopeSummaryRows({
        selectedScriptName: selection.selectedScript?.name,
        selectedSymbolsCount: selection.selectedSymbols.length,
        selectedTimeframesCount: selection.selectedTimeframes.length,
        activeOverrideCount: controller.preparedOptimizerOverrides.enabled.length,
        estimatedPresetCount: controller.estimatedPresetCount,
        estimatedTotalJobs: controller.estimatedTotalJobs,
        optimizerMode: selection.optimizerMode,
        rangeFrom: selection.rangeFrom,
        rangeTo: selection.rangeTo,
        scheduleLookbackAmount: selection.scheduleLookbackAmount,
        scheduleLookbackUnit: selection.scheduleLookbackUnit,
      }),
    [
      controller.estimatedPresetCount,
      controller.estimatedTotalJobs,
      controller.preparedOptimizerOverrides.enabled.length,
      selection.optimizerMode,
      selection.rangeFrom,
      selection.rangeTo,
      selection.scheduleLookbackAmount,
      selection.scheduleLookbackUnit,
      selection.selectedScript,
      selection.selectedSymbols.length,
      selection.selectedTimeframes.length,
    ]
  )

  const optimizerSpaceTopContributors = useMemo(
    () => formatOptimizerSpaceTopContributors(controller.optimizerSpaceEstimate.topDimensions),
    [controller.optimizerSpaceEstimate.topDimensions]
  )

  const isRunBlockedByPreflight =
    controller.preparedOptimizerOverrides.invalidReasons.length > 0 ||
    controller.optimizerSpaceEstimate.exceedsBackendLimit

  const { handleOpenResultInStudio, handleCreateBotFromResult } = useGridOptimizerResultActions({
    selectedScript: selection.selectedScript,
    activeRunInputSchema: controller.activeRunInputSchema,
    activeRunRange: controller.activeRunRequest?.range ?? undefined,
    setCurrentScript,
    setCode,
    setInputValues,
    setSymbol,
    setTimeframe,
    setBotDraft,
    onOpenStudio,
    onCreateBot,
  })

  const runBuilderNode = (
    <GridOptimizerBuilderHost
      embedded={embedded}
      contentView={shell.contentView}
      scripts={scripts}
      selection={selection}
      controller={controller}
      presets={presets}
      schedules={schedules}
      scopeSummaryRows={scopeSummaryRows}
      optimizerSpaceTopContributors={optimizerSpaceTopContributors}
      isRunBlockedByPreflight={isRunBlockedByPreflight}
      onClose={closeRunModal}
      onSaveSchedule={handleSaveScheduleAndClose}
      onRun={handleRunFromBuilder}
    />
  )

  const builderNode =
    embedded && shell.contentView === 'builder'
      ? resultsPortal
        ? createPortal(runBuilderNode, resultsPortal)
        : runBuilderNode
      : null

  const resultsNode = (
    <GridOptimizerResultsPanel
      resultsPortal={resultsPortal}
      results={controller.results}
      totalConfigs={controller.totalConfigs}
      evaluatedConfigs={controller.evaluatedConfigs}
      searchExhaustive={controller.searchExhaustive}
      adaptiveDiagnostics={controller.adaptiveDiagnostics}
      executionTime={controller.executionTime}
      activeRunId={controller.activeRunId}
      activeRunRequest={controller.activeRunRequest}
      activeRunInputSchema={controller.activeRunInputSchema}
      scriptCode={controller.activeRunRequest?.code ?? null}
      onOpenNewRun={handleOpenNewRun}
      onOpenResultInStudio={handleOpenResultInStudio}
      onCreateBotFromResult={handleCreateBotFromResult}
    />
  )

  const historyNode = (
    <GridOptimizerSidebarHost
      historyPortal={historyPortal}
      activeTab={shell.sidebarTab}
      contentView={shell.contentView}
      activeScheduleRunById={shell.activeScheduleRunById}
      controller={controller}
      schedules={schedules}
      repeatingRunId={repeatingRunId}
      onChangeTab={shell.setSidebarTab}
      onOpenNewRun={handleOpenNewRun}
      onOpenNewSchedule={handleOpenNewSchedule}
      onSelectRun={handleSelectRunFromHistory}
      onRepeatRun={handleRepeatRun}
      onEditSchedule={handleEditSchedule}
      onDeleteSchedule={shell.setDeleteScheduleCandidate}
    />
  )

  const deleteDialogs = (
    <GridOptimizerDeleteDialogs
      controller={controller}
      schedules={schedules}
      deleteScheduleCandidate={shell.deleteScheduleCandidate}
      setDeleteScheduleCandidate={shell.setDeleteScheduleCandidate}
    />
  )

  if (!embedded) {
    return (
      <>
        {runBuilderNode}
        {resultsNode}
        {historyNode}
        {deleteDialogs}
      </>
    )
  }

  return (
    <div className="flex h-full min-h-0 flex-col gap-4">
      {shell.contentView === 'builder' ? builderNode : resultsNode}
      {historyNode}
      {deleteDialogs}
    </div>
  )
}
