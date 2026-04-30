import type { Dispatch, SetStateAction } from 'react'
import type {
  OptimizerAdaptiveQualityPolicy,
  OptimizerExecutionMode,
  OptimizerRelativeRangeUnit,
} from '../../lib/api'
import GridOptimizerExecutionSetupPanel from './GridOptimizerExecutionSetupPanel'
import GridOptimizerScheduleSetupPanel from './GridOptimizerScheduleSetupPanel'
import GridOptimizerScopeSetupPanel from './GridOptimizerScopeSetupPanel'
import type { DateTimePickerComponent, GpuModeStatus, OptimizerModalMode, ScheduleCadenceKind } from './types'
import type { SpinEditRenderer, ScriptOption } from './gridOptimizerBuilderSetupShared'

type GridOptimizerBuilderSetupPanelProps = {
  scripts: ScriptOption[]
  selectedScriptId: string | null
  selectedScript: ScriptOption | null
  setSelectedScriptId: (scriptId: string, script?: ScriptOption) => void
  execModes: Array<{ value: OptimizerExecutionMode; label: string; description: string; disabled: boolean }>
  execMode: OptimizerExecutionMode
  setExecMode: Dispatch<SetStateAction<OptimizerExecutionMode>>
  adaptiveQuality: OptimizerAdaptiveQualityPolicy
  setAdaptiveQuality: Dispatch<SetStateAction<OptimizerAdaptiveQualityPolicy>>
  gpuModeStatus: GpuModeStatus
  topK: number
  setTopK: Dispatch<SetStateAction<number>>
  sortBy: string
  setSortBy: Dispatch<SetStateAction<string>>
  sortOptions: Array<{ value: string; label: string }>
  optimizerMode: OptimizerModalMode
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
  selectedSymbols: string[]
  setShowSymbolModal: Dispatch<SetStateAction<boolean>>
  selectedTimeframes: string[]
  availableTimeframes: string[]
  setSelectedTimeframes: Dispatch<SetStateAction<string[]>>
  toggleTimeframe: (timeframe: string) => void
  rangeFrom: string
  setRangeFrom: (value: string) => void
  rangeTo: string
  setRangeTo: (value: string) => void
  scheduleLookbackAmount: number
  setScheduleLookbackAmount: Dispatch<SetStateAction<number>>
  scheduleLookbackUnit: OptimizerRelativeRangeUnit
  setScheduleLookbackUnit: Dispatch<SetStateAction<OptimizerRelativeRangeUnit>>
  DateTimePicker: DateTimePickerComponent
  renderSpinEdit: SpinEditRenderer
  formatDateInputValue: (value: Date) => string
}

export default function GridOptimizerBuilderSetupPanel({
  scripts,
  selectedScriptId,
  selectedScript,
  setSelectedScriptId,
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
  sortOptions,
  optimizerMode,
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
  selectedSymbols,
  setShowSymbolModal,
  selectedTimeframes,
  availableTimeframes,
  setSelectedTimeframes,
  toggleTimeframe,
  rangeFrom,
  setRangeFrom,
  rangeTo,
  setRangeTo,
  scheduleLookbackAmount,
  setScheduleLookbackAmount,
  scheduleLookbackUnit,
  setScheduleLookbackUnit,
  DateTimePicker,
  renderSpinEdit,
  formatDateInputValue,
}: GridOptimizerBuilderSetupPanelProps) {
  return (
    <>
      <div className="grid shrink-0 gap-3 xl:grid-cols-[minmax(360px,0.84fr)_minmax(0,1.16fr)]">
        <GridOptimizerExecutionSetupPanel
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
          renderSpinEdit={renderSpinEdit}
        />

        <GridOptimizerScopeSetupPanel
          optimizerMode={optimizerMode}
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
          formatDateInputValue={formatDateInputValue}
        />
      </div>

      {optimizerMode === 'schedule' ? (
        <GridOptimizerScheduleSetupPanel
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
          renderSpinEdit={renderSpinEdit}
        />
      ) : null}
    </>
  )
}
