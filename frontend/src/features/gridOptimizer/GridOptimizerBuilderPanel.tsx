import { createPortal } from 'react-dom'
import type { Dispatch, SetStateAction } from 'react'
import type { InputSchemaItem, OptimizerGridPreset } from '../../lib/api'
import { X, Zap } from 'lucide-react'
import { cn } from '../../lib/cn'
import Button from '../../components/ui/Button'
import Input from '../../components/ui/Input'
import Select from '../../components/ui/Select'
import { NumericInput } from '../../components/settings/SettingsControls'
import { formatDateInputValue as formatOptimizerDateInputValue } from './utils'
import SymbolSearchModal from '../../components/SymbolSearchModal'
import { PanelContent, PanelHeader, PanelTitle } from '../../components/ui/Panel'
import GridOptimizerBuilderSetupPanel from './GridOptimizerBuilderSetupPanel'
import GridOptimizerLaunchReviewPanel from './GridOptimizerLaunchReviewPanel'
import GridOptimizerParameterGridPanel from './GridOptimizerParameterGridPanel'
import type {
  DateTimePickerComponent,
  OptimizerModalMode,
  OptimizerSelectOption,
  ParamOverride,
  ScheduleCadenceKind,
} from './types'

interface GridOptimizerBuilderPanelProps {
  open: boolean
  onClose: () => void
  presentation?: 'modal' | 'panel'
  showCloseButton?: boolean
  strategies: Array<{ id: string; name: string }>
  selectedStrategyId: string | null
  selectedStrategy: { id: string; name: string } | null
  setSelectedStrategyId: (strategyId: string) => void
  scopeSummaryRows: Array<{ label: string; value: string; description?: string }>
  optimizerSpaceEstimate: {
    inputCombinations: bigint
    marketSlots: bigint
    totalConfigs: bigint
    exceedsBackendLimit: boolean
    isLarge: boolean
  }
  optimizerSpaceTopContributors: string
  preparedOptimizerOverrides: {
    enabled: Array<{ id: string; label: string; count: number }>
    invalidReasons: string[]
  }
  selectedSymbols: string[]
  availableSymbols: string[]
  showSymbolModal: boolean
  setShowSymbolModal: Dispatch<SetStateAction<boolean>>
  symbolDraft: string[]
  handleSelectAllSymbols: () => void
  handleClearSymbols: () => void
  toggleDraftSymbol: (symbol: string) => void
  handleConfirmSymbols: () => void
  selectedTimeframes: string[]
  availableTimeframes: string[]
  setSelectedTimeframes: Dispatch<SetStateAction<string[]>>
  toggleTimeframe: (timeframe: string) => void
  rangeFrom: string
  setRangeFrom: (value: string) => void
  rangeTo: string
  setRangeTo: (value: string) => void
  showParams: boolean
  setShowParams: Dispatch<SetStateAction<boolean>>
  isLoadingInputs: boolean
  inputSchema: InputSchemaItem[]
  paramOverrides: Record<string, ParamOverride>
  presets: OptimizerGridPreset[]
  selectedPresetId: string | null
  presetName: string
  setPresetName: Dispatch<SetStateAction<string>>
  isLoadingPresets: boolean
  isSavingPreset: boolean
  isDeletingPreset: boolean
  presetError: string | null
  handleSelectPreset: (presetId: string | null) => void
  handleStartNewGrid: () => void
  handleSavePreset: (mode: 'update' | 'create') => Promise<void>
  handleDeletePreset: () => Promise<void>
  setParamEnabled: (inputId: string, enabled: boolean) => void
  updateNumericOverride: (inputId: string, field: 'min' | 'max' | 'step', value: number) => void
  toggleSelectOption: (inputId: string, option: OptimizerSelectOption, exclusive: boolean) => void
  execModes: Array<{ value: import('../../lib/api').OptimizerExecutionMode; label: string; description: string; disabled: boolean }>
  execMode: import('../../lib/api').OptimizerExecutionMode
  setExecMode: Dispatch<SetStateAction<import('../../lib/api').OptimizerExecutionMode>>
  gpuModeStatus: { disabled: boolean; summary: string; details: string[] }
  topK: number
  setTopK: Dispatch<SetStateAction<number>>
  sortBy: string
  setSortBy: Dispatch<SetStateAction<string>>
  optimizerMode: OptimizerModalMode
  editingScheduleId: string | null
  scheduleName: string
  setScheduleName: Dispatch<SetStateAction<string>>
  scheduleEnabled: boolean
  setScheduleEnabled: Dispatch<SetStateAction<boolean>>
  scheduleTimezone: string
  scheduleCadenceKind: ScheduleCadenceKind
  setScheduleCadenceKind: Dispatch<SetStateAction<ScheduleCadenceKind>>
  scheduleIntervalMinutes: number
  setScheduleIntervalMinutes: Dispatch<SetStateAction<number>>
  scheduleTimeOfDay: string
  setScheduleTimeOfDay: Dispatch<SetStateAction<string>>
  scheduleWeekdays: number[]
  toggleScheduleWeekday: (weekday: number) => void
  scheduleLookbackAmount: number
  setScheduleLookbackAmount: Dispatch<SetStateAction<number>>
  scheduleLookbackUnit: import('../../lib/api').OptimizerRelativeRangeUnit
  setScheduleLookbackUnit: Dispatch<SetStateAction<import('../../lib/api').OptimizerRelativeRangeUnit>>
  handleSaveSchedule: () => Promise<void>
  isSavingSchedule: boolean
  scheduleError: string | null
  runStatus: string | null
  handleRun: () => void
  isRunning: boolean
  isRunBlockedByPreflight: boolean
  handleCancel: () => void
  error: string | null
  runError: string | null
  DateTimePicker: DateTimePickerComponent
  formatPresetCount: (value: number | bigint) => string
  buildSelectOptions: (input: InputSchemaItem) => OptimizerSelectOption[]
  isBooleanInputType: (value: string) => boolean
  optionValueKey: (value: OptimizerSelectOption) => string
  optionLabel: (value: OptimizerSelectOption) => string
  sortOptions: Array<{ value: string; label: string }>
}

export default function GridOptimizerBuilderPanel(props: GridOptimizerBuilderPanelProps) {
  const {
    open,
    onClose,
    presentation = 'modal',
    showCloseButton = true,
    strategies,
    selectedStrategyId,
    selectedStrategy,
    setSelectedStrategyId,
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

  const runActionPanel = (
    <div className="flex flex-wrap items-center justify-end gap-3">
      {optimizerMode === 'manual' && runStatus ? (
        <div className="mr-auto rounded-[12px] border border-border/70 bg-[hsl(var(--surface-soft)/0.28)] px-3 py-2 text-xs text-muted-foreground">
          Status: <span className="font-medium text-foreground">{runStatus}</span>
        </div>
      ) : null}
      <Button
        onClick={() => {
          if (optimizerMode === 'schedule') {
            void handleSaveSchedule()
            return
          }
          handleRun()
        }}
        disabled={
          optimizerMode === 'schedule'
            ? isSavingSchedule || !selectedStrategy || isRunBlockedByPreflight
            : isRunning || !selectedStrategy || isRunBlockedByPreflight
        }
        variant="primary"
        size="md"
        className="min-h-[42px] min-w-[220px] px-6 shadow-[0_10px_22px_hsl(var(--shadow)/0.16)] hover:translate-y-0 hover:brightness-100"
      >
        <Zap size={16} />
        {optimizerMode === 'schedule'
          ? isSavingSchedule
            ? 'Saving...'
            : editingScheduleId
              ? 'Update Schedule'
              : 'Save Schedule'
          : isRunning
            ? 'Queued...'
            : 'Run Optimization'}
      </Button>
      {optimizerMode === 'manual' && isRunning ? (
        <Button onClick={handleCancel} variant="outline" size="md">
          Cancel
        </Button>
      ) : null}
    </div>
  )

  const compactScopeRows = scopeSummaryRows.filter((row) => row.label !== 'Strategy' && row.label !== 'Total jobs')

  const compactSummaryStrip =
    compactScopeRows.length > 0 ? (
      <div className="flex flex-wrap gap-2">
        {compactScopeRows.map((row) => (
          <div
            key={row.label}
            className="inline-flex max-w-full items-center gap-2 rounded-[12px] border border-border/70 bg-[hsl(var(--surface-soft)/0.34)] px-3 py-1.5 text-xs"
          >
            <span className="uppercase tracking-[0.14em] text-muted-foreground">{row.label}</span>
            <span className="truncate font-medium text-foreground">{row.value}</span>
          </div>
        ))}
      </div>
    ) : null

  const preflightNotice = preparedOptimizerOverrides.invalidReasons.length > 0 ? (
    <div className="rounded-[14px] border border-[hsl(var(--tv-red)/0.4)] bg-[hsl(var(--tv-red)/0.12)] px-3 py-2 text-xs text-[hsl(var(--tv-red))]">
      <div className="font-semibold">Fix invalid parameter ranges before launch</div>
      <ul className="mt-2 space-y-1">
        {preparedOptimizerOverrides.invalidReasons.map((reason) => (
          <li key={reason}>{reason}</li>
        ))}
      </ul>
    </div>
  ) : preparedOptimizerOverrides.enabled.length === 0 ? (
    <div className="rounded-[14px] border border-border/70 bg-[hsl(var(--surface-soft)/0.35)] px-3 py-2 text-xs text-muted-foreground">
      Enable at least one parameter to generate optimization presets.
    </div>
  ) : optimizerSpaceEstimate.exceedsBackendLimit ? (
    <div className="rounded-[14px] border border-[hsl(var(--tv-red)/0.4)] bg-[hsl(var(--tv-red)/0.12)] px-3 py-2 text-xs text-[hsl(var(--tv-red))]">
      Estimated {formatPresetCount(optimizerSpaceEstimate.inputCombinations)} combinations x{' '}
      {formatPresetCount(optimizerSpaceEstimate.marketSlots)} slots ={' '}
      {formatPresetCount(optimizerSpaceEstimate.totalConfigs)} configs.
    </div>
  ) : null

  const launchReviewPanel = (
    <GridOptimizerLaunchReviewPanel
      optimizerMode={optimizerMode}
      presentation={presentation}
      totalConfigs={optimizerSpaceEstimate.totalConfigs}
      inputCombinations={optimizerSpaceEstimate.inputCombinations}
      marketSlots={optimizerSpaceEstimate.marketSlots}
      preflightNotice={preflightNotice}
      errorMessage={optimizerMode === 'schedule' ? scheduleError : error ?? runError}
      compactSummaryStrip={compactSummaryStrip}
      actionPanel={runActionPanel}
      formatPresetCount={formatPresetCount}
    />
  )

  const presetToolbar = (
    <div className="space-y-3 border-t border-border/70 px-4 py-3">
      <div className="grid grid-cols-1 gap-3 xl:grid-cols-[minmax(0,220px)_minmax(0,1fr)_auto] xl:items-end">
        <div className="space-y-2">
          <label className="block text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
            Saved grid
          </label>
          <Select
            value={selectedPresetId ?? ''}
            onChange={(event) => handleSelectPreset(event.target.value || null)}
            disabled={isLoadingInputs || isLoadingPresets || inputSchema.length === 0}
            className="h-10"
            aria-label="Saved parameter grid"
          >
            <option value="">Current grid</option>
            {presets.map((preset) => (
              <option key={preset.id} value={preset.id}>
                {preset.name}
              </option>
            ))}
          </Select>
        </div>

        <div className="space-y-2">
          <label className="block text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
            Preset name
          </label>
          <Input
            value={presetName}
            onChange={(event) => setPresetName(event.target.value)}
            placeholder="Grid name"
            disabled={isLoadingInputs || inputSchema.length === 0}
            className="h-10"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2 xl:justify-end">
          <Button variant="outline" size="sm" onClick={handleStartNewGrid} disabled={isLoadingInputs || inputSchema.length === 0}>
            New
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void handleSavePreset(selectedPresetId ? 'update' : 'create')}
            disabled={isLoadingInputs || inputSchema.length === 0 || isSavingPreset}
          >
            {isSavingPreset ? 'Saving...' : selectedPresetId ? 'Save' : 'Save as new'}
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => void handleSavePreset('create')}
            disabled={isLoadingInputs || inputSchema.length === 0 || isSavingPreset}
          >
            Save copy
          </Button>
          <Button
            variant="danger"
            size="sm"
            onClick={() => void handleDeletePreset()}
            disabled={!selectedPresetId || isDeletingPreset}
          >
            {isDeletingPreset ? 'Deleting...' : 'Delete'}
          </Button>
        </div>
      </div>

      {presetError ? (
        <div className="rounded-[12px] border border-[hsl(var(--tv-red)/0.35)] bg-[hsl(var(--tv-red)/0.12)] px-3 py-2 text-xs text-[hsl(var(--tv-red))]">
          {presetError}
        </div>
      ) : null}
    </div>
  )

  const panel = (
    <div
      className={cn(
        'flex flex-col overflow-hidden',
        presentation === 'modal'
          ? 'shell-panel max-h-[92vh] rounded-[20px]'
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
            strategies={strategies}
            selectedStrategyId={selectedStrategyId}
            selectedStrategy={selectedStrategy}
            setSelectedStrategyId={setSelectedStrategyId}
            execModes={execModes}
            execMode={execMode}
            setExecMode={setExecMode}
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
