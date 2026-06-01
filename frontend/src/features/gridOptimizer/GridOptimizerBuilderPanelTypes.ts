import type { Dispatch, SetStateAction } from 'react'
import type {
  InputSchemaItem,
  OptimizerAdaptiveQualityPolicy,
  OptimizerExecutionMode,
  OptimizerGridPreset,
  OptimizerRelativeRangeUnit,
} from '../../lib/api'
import type {
  DateTimePickerComponent,
  OptimizerModalMode,
  OptimizerSelectOption,
  ParamOverride,
  ScheduleCadenceKind,
} from './types'

export interface GridOptimizerBuilderPanelProps {
  open: boolean
  onClose: () => void
  presentation?: 'modal' | 'panel'
  showCloseButton?: boolean
  scripts: Array<{ id: string; name: string; kind?: string | null }>
  selectedScriptId: string | null
  selectedScript: { id: string; name: string; kind?: string | null } | null
  setSelectedScriptId: (scriptId: string, script?: { id: string; name: string; kind?: string | null }) => void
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
  aiGridFillSummary: string | null
  handleAiFillGrid: () => Promise<void>
  isAiFillingGrid: boolean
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
  updateNumericOverride: (inputId: string, field: 'min' | 'max' | 'step' | 'fixedValue', value: number) => void
  toggleSelectOption: (inputId: string, option: OptimizerSelectOption, exclusive: boolean) => void
  execModes: Array<{ value: OptimizerExecutionMode; label: string; description: string; disabled: boolean }>
  execMode: OptimizerExecutionMode
  setExecMode: Dispatch<SetStateAction<OptimizerExecutionMode>>
  adaptiveQuality: OptimizerAdaptiveQualityPolicy
  setAdaptiveQuality: Dispatch<SetStateAction<OptimizerAdaptiveQualityPolicy>>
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
  scheduleLookbackUnit: OptimizerRelativeRangeUnit
  setScheduleLookbackUnit: Dispatch<SetStateAction<OptimizerRelativeRangeUnit>>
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
