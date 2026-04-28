import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import { cn } from '../../lib/cn'
import Button from '../../components/ui/Button'
import { NumericInput } from '../../components/settings/SettingsControls'
import { formatDateInputValue as formatOptimizerDateInputValue } from './utils'
import SymbolSearchModal from '../../components/SymbolSearchModal'
import { PanelContent, PanelHeader, PanelTitle } from '../../components/ui/Panel'
import GridOptimizerBuilderLaunchPanel from './GridOptimizerBuilderLaunchPanel'
import GridOptimizerBuilderSetupPanel from './GridOptimizerBuilderSetupPanel'
import GridOptimizerParameterGridPanel from './GridOptimizerParameterGridPanel'
import GridOptimizerPresetToolbar from './GridOptimizerPresetToolbar'
import type { GridOptimizerBuilderPanelProps } from './GridOptimizerBuilderPanelTypes'

export default function GridOptimizerBuilderPanel(props: GridOptimizerBuilderPanelProps) {
  const {
    open,
    onClose,
    presentation = 'modal',
    showCloseButton = true,
    scripts,
    selectedScriptId,
    selectedScript,
    setSelectedScriptId,
    scopeSummaryRows,
    optimizerSpaceEstimate,
    preparedOptimizerOverrides,
    selectedSymbols,
    availableSymbols,
    showSymbolModal,
    setShowSymbolModal,
    symbolDraft,
    handleSelectAllSymbols,
    handleClearSymbols,
    toggleDraftSymbol,
    handleConfirmSymbols,
    selectedTimeframes,
    availableTimeframes,
    setSelectedTimeframes,
    toggleTimeframe,
    rangeFrom,
    setRangeFrom,
    rangeTo,
    setRangeTo,
    showParams,
    setShowParams,
    isLoadingInputs,
    inputSchema,
    paramOverrides,
    presets,
    selectedPresetId,
    presetName,
    setPresetName,
    isLoadingPresets,
    isSavingPreset,
    isDeletingPreset,
    presetError,
    handleSelectPreset,
    handleStartNewGrid,
    handleSavePreset,
    handleDeletePreset,
    setParamEnabled,
    updateNumericOverride,
    toggleSelectOption,
    execModes,
    execMode,
    setExecMode,
    adaptiveQuality,
    setAdaptiveQuality,
    gpuModeStatus,
    topK,
    setTopK,
    sortBy,
    setSortBy,
    optimizerMode,
    editingScheduleId,
    scheduleName,
    setScheduleName,
    scheduleEnabled,
    setScheduleEnabled,
    scheduleTimezone,
    scheduleCadenceKind,
    setScheduleCadenceKind,
    scheduleIntervalMinutes,
    setScheduleIntervalMinutes,
    scheduleTimeOfDay,
    setScheduleTimeOfDay,
    scheduleWeekdays,
    toggleScheduleWeekday,
    scheduleLookbackAmount,
    setScheduleLookbackAmount,
    scheduleLookbackUnit,
    setScheduleLookbackUnit,
    handleSaveSchedule,
    isSavingSchedule,
    scheduleError,
    runStatus,
    handleRun,
    isRunning,
    isRunBlockedByPreflight,
    handleCancel,
    error,
    runError,
    DateTimePicker,
    formatPresetCount,
    buildSelectOptions,
    isBooleanInputType,
    optionValueKey,
    optionLabel,
    sortOptions,
  } = props

  if (!open) return null

  const renderSpinEdit = (
    value: number,
    onChange: (next: number) => void,
    options?: {
      min?: number
      max?: number
      step?: number
      fallbackValue?: number
      className?: string
      align?: 'left' | 'center' | 'right'
    }
  ) => (
    <NumericInput
      value={value}
      onChange={onChange}
      min={options?.min}
      max={options?.max}
      step={options?.step ?? 1}
      fallbackValue={options?.fallbackValue ?? value}
      size="md"
      showStepper
      stepperVisibility="always"
      className={options?.className ?? 'w-full'}
      align={options?.align ?? 'left'}
    />
  )

  const launchReviewPanel = (
    <GridOptimizerBuilderLaunchPanel
      optimizerMode={optimizerMode}
      presentation={presentation}
      editingScheduleId={editingScheduleId}
      selectedScript={selectedScript}
      scopeSummaryRows={scopeSummaryRows}
      optimizerSpaceEstimate={optimizerSpaceEstimate}
      preparedOptimizerOverrides={preparedOptimizerOverrides}
      formatPresetCount={formatPresetCount}
      scheduleError={scheduleError}
      error={error}
      runError={runError}
      runStatus={runStatus}
      isSavingSchedule={isSavingSchedule}
      isRunning={isRunning}
      isRunBlockedByPreflight={isRunBlockedByPreflight}
      handleSaveSchedule={handleSaveSchedule}
      handleRun={handleRun}
      handleCancel={handleCancel}
    />
  )

  const presetToolbar = (
    <GridOptimizerPresetToolbar
      handleDeletePreset={handleDeletePreset}
      handleSavePreset={handleSavePreset}
      handleSelectPreset={handleSelectPreset}
      handleStartNewGrid={handleStartNewGrid}
      inputSchema={inputSchema}
      isDeletingPreset={isDeletingPreset}
      isLoadingInputs={isLoadingInputs}
      isLoadingPresets={isLoadingPresets}
      isSavingPreset={isSavingPreset}
      presetError={presetError}
      presetName={presetName}
      presets={presets}
      selectedPresetId={selectedPresetId}
      setPresetName={setPresetName}
    />
  )

  const panel = (
    <div
      className={cn(
        'flex flex-col overflow-hidden',
        presentation === 'modal'
          ? 'shell-panel max-h-[92vh] rounded-lg'
          : 'h-full min-h-0 bg-transparent',
      )}
    >
      <PanelHeader
        className={cn(
          'border-b border-border/65 bg-[hsl(var(--surface-soft)/0.14)] px-4 py-2.5',
          presentation === 'panel' && 'border-b border-border/55 bg-transparent px-5 pb-3 pt-3'
        )}
      >
        <div className="flex w-full min-w-0 flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <PanelTitle>
              {optimizerMode === 'schedule'
                ? editingScheduleId
                  ? 'Edit Optimizer Schedule'
                  : 'New Optimizer Schedule'
                : 'New Optimizer Run'}
            </PanelTitle>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {showCloseButton ? (
              presentation === 'panel' ? (
                <Button type="button" variant="ghost" size="sm" onClick={onClose} className="h-9 rounded-[12px] px-3">
                  Close
                </Button>
              ) : (
                <button
                  type="button"
                  onClick={onClose}
                  className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[12px] border border-border/70 text-muted-foreground transition hover:border-border hover:bg-[hsl(var(--surface-soft)/0.45)] hover:text-foreground"
                  aria-label="Close optimizer builder"
                >
                  <X size={16} />
                </button>
              )
            ) : null}
          </div>
        </div>
      </PanelHeader>

      <PanelContent
        className={cn(
          'flex min-h-0 flex-1 flex-col overflow-hidden bg-[hsl(var(--surface)/0.28)] px-4 pb-4 pt-3',
          presentation === 'panel' && 'bg-transparent px-5 pb-4 pt-3'
        )}
      >
        <div className="flex min-h-0 w-full min-w-0 flex-1 flex-col gap-3 overflow-hidden">
          <GridOptimizerBuilderSetupPanel
            scripts={scripts}
            selectedScriptId={selectedScriptId}
            selectedScript={selectedScript}
            setSelectedScriptId={setSelectedScriptId}
            execModes={execModes}
            execMode={execMode}
            setExecMode={setExecMode}
            adaptiveQuality={adaptiveQuality}
            setAdaptiveQuality={setAdaptiveQuality}
            gpuModeStatus={gpuModeStatus}
            topK={topK}
            setTopK={setTopK}
            sortBy={sortBy}
            setSortBy={setSortBy}
            sortOptions={sortOptions}
            optimizerMode={optimizerMode}
            scheduleName={scheduleName}
            setScheduleName={setScheduleName}
            scheduleEnabled={scheduleEnabled}
            setScheduleEnabled={setScheduleEnabled}
            scheduleTimezone={scheduleTimezone}
            scheduleCadenceKind={scheduleCadenceKind}
            setScheduleCadenceKind={setScheduleCadenceKind}
            scheduleIntervalMinutes={scheduleIntervalMinutes}
            setScheduleIntervalMinutes={setScheduleIntervalMinutes}
            scheduleTimeOfDay={scheduleTimeOfDay}
            setScheduleTimeOfDay={setScheduleTimeOfDay}
            scheduleWeekdays={scheduleWeekdays}
            toggleScheduleWeekday={toggleScheduleWeekday}
            selectedSymbols={selectedSymbols}
            setShowSymbolModal={setShowSymbolModal}
            selectedTimeframes={selectedTimeframes}
            availableTimeframes={availableTimeframes}
            setSelectedTimeframes={setSelectedTimeframes}
            toggleTimeframe={toggleTimeframe}
            rangeFrom={rangeFrom}
            setRangeFrom={setRangeFrom}
            rangeTo={rangeTo}
            setRangeTo={setRangeTo}
            scheduleLookbackAmount={scheduleLookbackAmount}
            setScheduleLookbackAmount={setScheduleLookbackAmount}
            scheduleLookbackUnit={scheduleLookbackUnit}
            setScheduleLookbackUnit={setScheduleLookbackUnit}
            DateTimePicker={DateTimePicker}
            renderSpinEdit={renderSpinEdit}
            formatDateInputValue={formatOptimizerDateInputValue}
          />

          <GridOptimizerParameterGridPanel
            showParams={showParams}
            setShowParams={setShowParams}
            isLoadingInputs={isLoadingInputs}
            presetToolbar={presetToolbar}
            inputSchema={inputSchema}
            paramOverrides={paramOverrides}
            buildSelectOptions={buildSelectOptions}
            isBooleanInputType={isBooleanInputType}
            optionValueKey={optionValueKey}
            optionLabel={optionLabel}
            setParamEnabled={setParamEnabled}
            updateNumericOverride={updateNumericOverride}
            toggleSelectOption={toggleSelectOption}
            renderSpinEdit={renderSpinEdit}
          />
        </div>
      </PanelContent>

      <div className="w-full">{launchReviewPanel}</div>
    </div>
  )

  const symbolModal = (
    <SymbolSearchModal
      mode="multiple"
      open={showSymbolModal}
      symbols={availableSymbols}
      selectedSymbols={symbolDraft}
      onToggle={toggleDraftSymbol}
      onConfirm={handleConfirmSymbols}
      onClose={() => setShowSymbolModal(false)}
      onSelectAll={handleSelectAllSymbols}
      onClear={handleClearSymbols}
      title={`Select Pairs (${symbolDraft.length} selected)`}
    />
  )

  if (presentation === 'panel') {
    return (
      <>
        {panel}
        {symbolModal}
      </>
    )
  }

  const body = (
    <>
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-[hsl(var(--shadow)/0.72)] px-4 py-6"
        onClick={onClose}
      >
        <div className="w-[min(1100px,96vw)] max-h-[92vh]" onClick={(event) => event.stopPropagation()}>
          {panel}
        </div>
      </div>
      {symbolModal}
    </>
  )

  return createPortal(body, document.body)
}
