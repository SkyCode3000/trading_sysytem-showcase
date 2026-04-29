import { createPortal } from 'react-dom'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { shallow } from 'zustand/shallow'
import type { OptimizerSchedule } from '../../lib/api'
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
import useGridOptimizerHealthMonitor from './useGridOptimizerHealthMonitor'
import useScriptCompileStatus from '../../components/scriptCompile/useScriptCompileStatus'
import StrategyControlCard from '../../components/StrategyControlCard'
import { buildActiveScheduleRunById } from './runHelpers'
import {
  buildGridOptimizerScopeSummaryRows,
  formatOptimizerSpaceTopContributors,
} from './gridOptimizerSummaryModel'
import type { GridOptimizerContentView, GridOptimizerSidebarTab } from './gridOptimizerShellTypes'

interface GridOptimizerProps {
  onClose?: () => void
  embedded?: boolean
  onOpenStudio?: () => void
  onCreateBot?: () => void
  resultsPortal?: HTMLElement | null
  historyPortal?: HTMLElement | null
}

export default function GridOptimizer({
  onClose: onCloseProp,
  embedded,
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
  const [deleteScheduleCandidate, setDeleteScheduleCandidate] = useState<OptimizerSchedule | null>(null)
  const [sidebarTab, setSidebarTab] = useState<GridOptimizerSidebarTab>('runs')
  const [contentView, setContentView] = useState<GridOptimizerContentView>('results')

  const selection = useGridOptimizerSelectionMenus({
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
  const healthMonitor = useGridOptimizerHealthMonitor(
    lastOptimizerUpdate?.status === 'completed'
      ? `${lastOptimizerUpdate.run_id}:${lastOptimizerUpdate.status}`
      : null,
  )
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
    setContentView,
    setSidebarTab,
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

  const activeScheduleRunById = useMemo(
    () => buildActiveScheduleRunById(controller.runHistory),
    [controller.runHistory],
  )
  const controlSlot = (
    <StrategyControlCard
      scriptId={selection.selectedScript?.id ?? null}
      scriptName={selection.selectedScript?.name ?? null}
      context="lab"
      compact
      onOpenStudio={onOpenStudio}
      onOpenBots={onCreateBot}
    />
  )

  const closeRunModal = useCallback(() => {
    clearPendingRequestDraft()
    if (embedded) {
      selection.setIsRunModalOpen(false)
      setContentView('results')
      return
    }
    onCloseProp?.()
  }, [clearPendingRequestDraft, embedded, onCloseProp, selection])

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
    <GridOptimizerBuilderHost
      embedded={embedded}
      contentView={contentView}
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
      activeTab={sidebarTab}
      contentView={contentView}
      activeScheduleRunById={activeScheduleRunById}
      controller={controller}
      schedules={schedules}
      healthSnapshots={healthMonitor.snapshots}
      healthPolicies={healthMonitor.policies}
      healthPolicyActions={healthMonitor.actions}
      healthBots={healthMonitor.bots}
      controlSlot={controlSlot}
      isLoadingHealthSnapshots={healthMonitor.isLoading}
      isSavingHealthPolicy={healthMonitor.isSavingPolicy}
      healthError={healthMonitor.error}
      repeatingRunId={repeatingRunId}
      onChangeTab={setSidebarTab}
      onRefreshHealth={healthMonitor.refresh}
      onSaveHealthPolicy={healthMonitor.savePolicy}
      onOpenNewRun={handleOpenNewRun}
      onOpenNewSchedule={handleOpenNewSchedule}
      onSelectRun={handleSelectRunFromHistory}
      onRepeatRun={handleRepeatRun}
      onEditSchedule={handleEditSchedule}
      onDeleteSchedule={setDeleteScheduleCandidate}
    />
  )

  const deleteDialogs = (
    <GridOptimizerDeleteDialogs
      controller={controller}
      schedules={schedules}
      deleteScheduleCandidate={deleteScheduleCandidate}
      setDeleteScheduleCandidate={setDeleteScheduleCandidate}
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
      {contentView === 'builder' ? builderNode : resultsNode}
      {historyNode}
      {deleteDialogs}
    </div>
  )
}
