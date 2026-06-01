import type useGridOptimizerController from './useGridOptimizerController'
import type useGridOptimizerPresets from './useGridOptimizerPresets'
import type useGridOptimizerSchedules from './useGridOptimizerSchedules'
import type useGridOptimizerSelectionMenus from './useGridOptimizerSelectionMenus'
import type { GridOptimizerContentView } from './gridOptimizerShellTypes'
import GridOptimizerBuilderPanel from './GridOptimizerBuilderPanel'
import DateTimePicker from './DateTimePicker'
import type { ScriptOption } from './gridOptimizerSelectionModel'
import useGridOptimizerAiGridFill from './useGridOptimizerAiGridFill'
import {
  SORT_OPTIONS,
  buildSelectOptions,
  formatPresetCount,
  isBooleanInputType,
  optionLabel,
  optionValueKey,
} from './utils'

type GridOptimizerBuilderHostProps = {
  embedded?: boolean
  contentView: GridOptimizerContentView
  scripts: ScriptOption[]
  selection: ReturnType<typeof useGridOptimizerSelectionMenus>
  controller: ReturnType<typeof useGridOptimizerController>
  presets: ReturnType<typeof useGridOptimizerPresets>
  schedules: ReturnType<typeof useGridOptimizerSchedules>
  scopeSummaryRows: Array<{ label: string; value: string; description?: string }>
  optimizerSpaceTopContributors: string
  isRunBlockedByPreflight: boolean
  onClose: () => void
  onSaveSchedule: () => Promise<void>
  onRun: () => Promise<void>
}

export default function GridOptimizerBuilderHost({
  embedded,
  contentView,
  scripts,
  selection,
  controller,
  presets,
  schedules,
  scopeSummaryRows,
  optimizerSpaceTopContributors,
  isRunBlockedByPreflight,
  onClose,
  onSaveSchedule,
  onRun,
}: GridOptimizerBuilderHostProps) {
  const aiGridFill = useGridOptimizerAiGridFill({
    inputSchema: controller.inputSchema,
    rangeFrom: selection.rangeFrom,
    rangeTo: selection.rangeTo,
    replaceParamOverrides: controller.replaceParamOverrides,
    selectedScript: selection.selectedScript,
    selectedSymbols: selection.selectedSymbols,
    selectedTimeframes: selection.selectedTimeframes,
    setExecMode: (value) => selection.setExecMode(value),
    setError: controller.setError,
    setRangeFrom: selection.setRangeFrom,
    setRangeTo: selection.setRangeTo,
    setShowParams: selection.setShowParams,
    setSelectedSymbols: selection.setSelectedSymbols,
    setSelectedTimeframes: selection.setSelectedTimeframes,
    setSortBy: selection.setSortBy,
    setSymbolDraft: selection.setSymbolDraft,
    setTopK: selection.setTopK,
    sortBy: selection.sortBy,
    topK: selection.topK,
  })

  return (
    <GridOptimizerBuilderPanel
      open={embedded ? contentView === 'builder' : !embedded || selection.isRunModalOpen}
      onClose={onClose}
      presentation={embedded ? 'panel' : 'modal'}
      showCloseButton
      scripts={scripts}
      selectedScriptId={selection.selectedScriptId}
      selectedScript={selection.selectedScript}
      setSelectedScriptId={selection.setSelectedScriptId}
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
      aiGridFillSummary={aiGridFill.aiGridFillSummary}
      handleAiFillGrid={aiGridFill.handleAiFillGrid}
      isAiFillingGrid={aiGridFill.isAiFillingGrid}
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
      adaptiveQuality={selection.adaptiveQuality}
      setAdaptiveQuality={selection.setAdaptiveQuality}
      gpuModeStatus={controller.gpuModeStatus}
      topK={selection.topK}
      setTopK={selection.setTopK}
      sortBy={selection.sortBy}
      setSortBy={selection.setSortBy}
      optimizerMode={selection.optimizerMode}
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
      handleSaveSchedule={onSaveSchedule}
      isSavingSchedule={schedules.isSavingSchedule}
      scheduleError={schedules.scheduleError}
      runStatus={controller.isRunning ? controller.runStatus : null}
      handleRun={onRun}
      isRunning={controller.isRunning}
      isRunBlockedByPreflight={isRunBlockedByPreflight}
      handleCancel={() => void controller.handleCancel()}
      error={controller.error}
      runError={controller.isRunning ? controller.runError : null}
      DateTimePicker={DateTimePicker}
      formatPresetCount={formatPresetCount}
      buildSelectOptions={buildSelectOptions}
      isBooleanInputType={isBooleanInputType}
      optionValueKey={optionValueKey}
      optionLabel={optionLabel}
      sortOptions={SORT_OPTIONS}
    />
  )
}
