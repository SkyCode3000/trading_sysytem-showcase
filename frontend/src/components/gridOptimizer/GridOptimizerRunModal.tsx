import { createPortal } from 'react-dom'
import type { ComponentType, Dispatch, SetStateAction } from 'react'
import type {
  InputSchemaItem,
  OptimizerExecutionMode,
  OptimizerGridPreset,
  OptimizerRelativeRangeUnit,
} from '../../lib/api'
import { ChevronDown, ChevronUp, Loader2, X, Zap } from 'lucide-react'
import { cn } from '../../lib/cn'
import Button from '../ui/Button'
import Checkbox from '../ui/Checkbox'
import Input from '../ui/Input'
import Select from '../ui/Select'
import { NumericInput } from '../settings/SettingsControls'
import { resolveInputParamType } from '../../lib/pineInputs'
import { formatDateInputValue as formatOptimizerDateInputValue } from './utils'
import SymbolSearchModal from '../SymbolSearchModal'
import { Panel, PanelContent, PanelHeader, PanelTitle } from '../ui/Panel'
import type { OptimizerSelectOption, ParamOverride } from './types'

type RangePresetId = '1w' | '1m' | '3m' | '1y' | 'all'
type ScheduleLookbackPresetId =
  | '1h'
  | '2h'
  | '3h'
  | '5h'
  | '6h'
  | '12h'
  | '1d'
  | '2d'
  | '3d'
  | '5d'
  | '1w'
  | '1m'
type OptimizerModalMode = 'manual' | 'schedule'
type ScheduleCadenceKind = 'interval' | 'daily' | 'weekly'

type FloatingMenuState = {
  open: boolean
  setOpen: Dispatch<SetStateAction<boolean>>
  style: { top: number; left: number; width: number } | null
  containerRef: { current: HTMLDivElement | null }
  triggerRef: { current: HTMLButtonElement | null }
  popoverRef: { current: HTMLDivElement | null }
}

type DateTimePickerComponent = ComponentType<{
  value: string
  onChange: (value: string) => void
  placeholder?: string
  prefixLabel?: string
}>

interface GridOptimizerRunModalProps {
  open: boolean
  onClose: () => void
  strategies: Array<{ id: string; name: string; code: string }>
  selectedStrategyId: string | null
  selectedStrategy: { id: string; name: string; code: string } | null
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
  execModes: Array<{ value: OptimizerExecutionMode; label: string; description: string; disabled: boolean }>
  execMode: OptimizerExecutionMode
  setExecMode: Dispatch<SetStateAction<OptimizerExecutionMode>>
  gpuModeStatus: { disabled: boolean; summary: string; details: string[] }
  topK: number
  setTopK: Dispatch<SetStateAction<number>>
  sortBy: string
  setSortBy: Dispatch<SetStateAction<string>>
  optimizerMode: OptimizerModalMode
  setOptimizerMode: Dispatch<SetStateAction<OptimizerModalMode>>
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
  strategyMenu: FloatingMenuState
  modeMenu: FloatingMenuState
  sortMenu: FloatingMenuState
  DateTimePicker: DateTimePickerComponent
  formatPresetCount: (value: number | bigint) => string
  buildSelectOptions: (input: InputSchemaItem) => OptimizerSelectOption[]
  isBooleanInputType: (value: string) => boolean
  optionValueKey: (value: OptimizerSelectOption) => string
  optionLabel: (value: OptimizerSelectOption) => string
  sortOptions: Array<{ value: string; label: string }>
}

const Popover = ({ menu, children }: { menu: FloatingMenuState; children: React.ReactNode }) => {
  if (!menu.open || !menu.style) return null
  return createPortal(
    <div
      ref={menu.popoverRef}
      style={{ position: 'fixed', top: menu.style.top, left: menu.style.left, width: menu.style.width, zIndex: 60 }}
      className="shell-panel rounded-[20px] border border-[hsl(var(--panel-border))] bg-[hsl(var(--panel-bg))] shadow-xl"
    >
      {children}
    </div>,
    document.body
  )
}

const RANGE_PRESETS: Array<{ id: RangePresetId; label: string }> = [
  { id: '1w', label: '1W' },
  { id: '1m', label: '1M' },
  { id: '3m', label: '3M' },
  { id: '1y', label: '1Y' },
  { id: 'all', label: 'All' },
]

const SCHEDULE_WEEKDAYS = [
  { value: 1, label: 'Mon' },
  { value: 2, label: 'Tue' },
  { value: 3, label: 'Wed' },
  { value: 4, label: 'Thu' },
  { value: 5, label: 'Fri' },
  { value: 6, label: 'Sat' },
  { value: 7, label: 'Sun' },
]

const SCHEDULE_LOOKBACK_PRESETS: Array<{
  id: ScheduleLookbackPresetId
  label: string
  amount: number
  unit: OptimizerRelativeRangeUnit
}> = [
  { id: '1h', label: '1H', amount: 1, unit: 'hour' },
  { id: '2h', label: '2H', amount: 2, unit: 'hour' },
  { id: '3h', label: '3H', amount: 3, unit: 'hour' },
  { id: '5h', label: '5H', amount: 5, unit: 'hour' },
  { id: '6h', label: '6H', amount: 6, unit: 'hour' },
  { id: '12h', label: '12H', amount: 12, unit: 'hour' },
  { id: '1d', label: '1D', amount: 1, unit: 'day' },
  { id: '2d', label: '2D', amount: 2, unit: 'day' },
  { id: '3d', label: '3D', amount: 3, unit: 'day' },
  { id: '5d', label: '5D', amount: 5, unit: 'day' },
  { id: '1w', label: '1W', amount: 1, unit: 'week' },
  { id: '1m', label: '1M', amount: 1, unit: 'month' },
]

const LOOKBACK_UNIT_OPTIONS: Array<{ value: OptimizerRelativeRangeUnit; label: string }> = [
  { value: 'hour', label: 'Hours' },
  { value: 'day', label: 'Days' },
  { value: 'week', label: 'Weeks' },
  { value: 'month', label: 'Months' },
]

function OptionChipButton({
  active,
  onClick,
  children,
  className,
}: {
  active: boolean
  onClick: () => void
  children: string
  className?: string
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'inline-flex items-center justify-center rounded-[12px] border px-3 py-1.5 text-xs font-medium transition',
        active
          ? 'border-primary/35 bg-primary/12 text-primary'
          : 'border-border/80 bg-background/25 text-foreground/86 hover:border-primary/20 hover:text-foreground',
        className
      )}
    >
      {children}
    </button>
  )
}

function BooleanOptionGroup({
  selectedValues,
  onToggle,
  trueLabel = 'True',
  falseLabel = 'False',
}: {
  selectedValues: OptimizerSelectOption[]
  onToggle: (option: boolean) => void
  trueLabel?: string
  falseLabel?: string
}) {
  const hasTrue = selectedValues.some((value) => value === true)
  const hasFalse = selectedValues.some((value) => value === false)

  return (
    <div className="inline-flex items-center rounded-[14px] border border-border/80 bg-[hsl(var(--surface-soft)/0.42)] p-1">
      <OptionChipButton active={hasTrue} onClick={() => onToggle(true)} className="min-w-[64px] rounded-[10px]">
        {trueLabel}
      </OptionChipButton>
      <OptionChipButton active={hasFalse} onClick={() => onToggle(false)} className="min-w-[64px] rounded-[10px]">
        {falseLabel}
      </OptionChipButton>
    </div>
  )
}

export default function GridOptimizerRunModal(props: GridOptimizerRunModalProps) {
  const {
    open, onClose, strategies, selectedStrategyId, selectedStrategy, setSelectedStrategyId,
    scopeSummaryRows, optimizerSpaceEstimate, optimizerSpaceTopContributors, preparedOptimizerOverrides,
    selectedSymbols, availableSymbols, showSymbolModal, setShowSymbolModal,
    symbolDraft, handleSelectAllSymbols, handleClearSymbols, toggleDraftSymbol, handleConfirmSymbols,
    selectedTimeframes, availableTimeframes, setSelectedTimeframes, toggleTimeframe,
    rangeFrom, setRangeFrom, rangeTo, setRangeTo, showParams, setShowParams, isLoadingInputs, inputSchema,
    paramOverrides, presets, selectedPresetId, presetName, setPresetName, isLoadingPresets, isSavingPreset,
    isDeletingPreset, presetError, handleSelectPreset, handleStartNewGrid, handleSavePreset, handleDeletePreset,
    setParamEnabled, updateNumericOverride, toggleSelectOption, execModes, execMode, setExecMode,
    gpuModeStatus, topK, setTopK, sortBy, setSortBy, optimizerMode, setOptimizerMode, editingScheduleId,
    scheduleName, setScheduleName, scheduleEnabled, setScheduleEnabled, scheduleTimezone,
    scheduleCadenceKind, setScheduleCadenceKind, scheduleIntervalMinutes, setScheduleIntervalMinutes,
    scheduleTimeOfDay, setScheduleTimeOfDay, scheduleWeekdays, toggleScheduleWeekday,
    scheduleLookbackAmount, setScheduleLookbackAmount, scheduleLookbackUnit, setScheduleLookbackUnit,
    handleSaveSchedule, isSavingSchedule, scheduleError, runStatus, handleRun, isRunning, isRunBlockedByPreflight,
    handleCancel, error, runError, strategyMenu,
    modeMenu, sortMenu, DateTimePicker, formatPresetCount, buildSelectOptions,
    isBooleanInputType, optionValueKey, optionLabel, sortOptions,
  } = props

  if (!open) return null

  const applyRangePreset = (presetId: RangePresetId) => {
    if (presetId === 'all') {
      setRangeFrom('')
      setRangeTo('')
      return
    }

    const to = new Date()
    to.setSeconds(0, 0)
    const from = new Date(to)

    if (presetId === '1w') {
      from.setDate(from.getDate() - 7)
    } else if (presetId === '1m') {
      from.setMonth(from.getMonth() - 1)
    } else if (presetId === '3m') {
      from.setMonth(from.getMonth() - 3)
    } else if (presetId === '1y') {
      from.setFullYear(from.getFullYear() - 1)
    }

    setRangeFrom(formatOptimizerDateInputValue(from))
    setRangeTo(formatOptimizerDateInputValue(to))
  }

  const activeScheduleLookbackPreset = SCHEDULE_LOOKBACK_PRESETS.find(
    (preset) =>
      preset.amount === scheduleLookbackAmount &&
      preset.unit === scheduleLookbackUnit
  )?.id

  const applyScheduleLookbackPreset = (presetId: ScheduleLookbackPresetId) => {
    const preset = SCHEDULE_LOOKBACK_PRESETS.find((item) => item.id === presetId)
    if (!preset) return
    setScheduleLookbackAmount(preset.amount)
    setScheduleLookbackUnit(preset.unit)
  }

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
      showStepper
      stepperVisibility="always"
      className={options?.className ?? 'w-full'}
      align={options?.align ?? 'left'}
    />
  )

  const executionControlsPanel = (
    <Panel className="rounded-[16px]">
      <PanelContent className="space-y-3 px-5 py-4">
        <div className="grid grid-cols-1 gap-3 xl:grid-cols-[minmax(0,1.25fr)_auto_auto] xl:items-end">
          <div className="space-y-2">
            <label className="block text-sm font-semibold">Execution mode</label>
            <div ref={modeMenu.containerRef} className="relative">
              <button
                type="button"
                ref={modeMenu.triggerRef}
                onClick={() => modeMenu.setOpen((prev) => !prev)}
                className="flex h-10 w-full items-center justify-between rounded-[12px] border border-border/85 bg-[hsl(var(--surface-soft)/0.72)] px-3.5 text-sm"
                aria-expanded={modeMenu.open}
              >
                <span>{execModes.find((mode) => mode.value === execMode)?.label ?? 'Mode'}</span>
                <ChevronDown size={16} className="text-muted-foreground" />
              </button>
              <Popover menu={modeMenu}>
                <div className="max-h-60 overflow-auto py-1">
                  {execModes.map((mode) => (
                    <button
                      key={mode.value}
                      type="button"
                      onClick={() => {
                        if (mode.disabled) return
                        setExecMode(mode.value)
                        modeMenu.setOpen(false)
                      }}
                      disabled={mode.disabled}
                      className={`w-full px-3 py-2 text-left text-sm transition ${
                        execMode === mode.value ? 'bg-[hsl(var(--surface-soft)/0.45)]' : 'hover:bg-[hsl(var(--surface-soft)/0.35)]'
                      } ${mode.disabled ? 'cursor-not-allowed text-muted-foreground/55' : ''}`}
                    >
                      <div className="font-medium">{mode.label}</div>
                      <div className="mt-0.5 text-xs text-muted-foreground">{mode.description}</div>
                    </button>
                  ))}
                </div>
              </Popover>
            </div>
          </div>

          <div className="space-y-2">
            <label className="block text-sm font-semibold">Top K</label>
            {renderSpinEdit(topK, (next) => setTopK(Math.max(1, Math.trunc(next))), {
              min: 1,
              step: 1,
              fallbackValue: 20,
              className: 'w-full min-w-[112px]',
            })}
          </div>

          <div className="space-y-2">
            <label className="block text-sm font-semibold">Sort by</label>
            <div ref={sortMenu.containerRef} className="relative">
              <button
                type="button"
                ref={sortMenu.triggerRef}
                onClick={() => sortMenu.setOpen((prev) => !prev)}
                className="flex h-10 min-w-[210px] items-center justify-between rounded-[12px] border border-border/85 bg-[hsl(var(--surface-soft)/0.72)] px-3.5 text-sm"
                aria-expanded={sortMenu.open}
              >
                <span>{sortOptions.find((option) => option.value === sortBy)?.label ?? 'Sort by'}</span>
                <ChevronDown size={16} className="text-muted-foreground" />
              </button>
              <Popover menu={sortMenu}>
                <div className="max-h-60 overflow-auto py-1">
                  {sortOptions.map((option) => (
                    <button
                      key={option.value}
                      type="button"
                      onClick={() => {
                        setSortBy(option.value)
                        sortMenu.setOpen(false)
                      }}
                      className={`w-full px-3 py-2 text-left text-sm transition ${
                        sortBy === option.value ? 'bg-[hsl(var(--surface-soft)/0.45)]' : 'hover:bg-[hsl(var(--surface-soft)/0.35)]'
                      }`}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              </Popover>
            </div>
          </div>
        </div>

        {gpuModeStatus.disabled && (
          <div className="rounded-[14px] border border-border/70 bg-[hsl(var(--surface-soft)/0.42)] px-3 py-2">
            <div className="text-xs font-semibold text-foreground">Why GPU optimization is disabled</div>
            <div className="mt-1 text-xs text-muted-foreground">{gpuModeStatus.summary}</div>
            <ul className="mt-2 space-y-1 text-xs text-muted-foreground">
              {gpuModeStatus.details.map((detail, index) => (
                <li key={`${index}-${detail}`}>{detail}</li>
              ))}
            </ul>
          </div>
        )}
      </PanelContent>
    </Panel>
  )

  const schedulerControlsPanel =
    optimizerMode === 'schedule' ? (
      <Panel className="rounded-[16px]">
        <PanelContent className="space-y-3 px-5 py-4">
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1.2fr)_auto_auto] lg:items-end">
            <div className="space-y-2">
              <label className="block text-sm font-semibold">Schedule name</label>
              <Input
                value={scheduleName}
                onChange={(event) => setScheduleName(event.target.value)}
                placeholder="Regular optimizer scan"
                className="h-10"
              />
            </div>

            <div className="space-y-2">
              <label className="block text-sm font-semibold">Cadence</label>
              <Select
                value={scheduleCadenceKind}
                onChange={(event) => setScheduleCadenceKind(event.target.value as ScheduleCadenceKind)}
                className="h-10 min-w-[180px]"
              >
                <option value="interval">Every interval</option>
                <option value="daily">Daily</option>
                <option value="weekly">Weekly</option>
              </Select>
            </div>

            <div className="flex h-10 items-center justify-end">
              <Checkbox
                checked={scheduleEnabled}
                onChange={setScheduleEnabled}
                label="Enabled"
                className="items-center"
                labelClassName="text-sm font-medium leading-none"
              />
            </div>
          </div>

          {scheduleCadenceKind === 'interval' ? (
            <div className="grid grid-cols-1 gap-3 lg:grid-cols-[minmax(0,220px)_minmax(0,1fr)] lg:items-end">
              <div className="space-y-2">
                <label className="block text-sm font-semibold">Every (minutes)</label>
                {renderSpinEdit(
                  scheduleIntervalMinutes,
                  (next) => setScheduleIntervalMinutes(Math.max(5, Math.trunc(next))),
                  {
                    min: 5,
                    step: 5,
                    fallbackValue: 240,
                    className: 'w-full',
                  }
                )}
              </div>
              <div className="rounded-[14px] border border-border/70 bg-[hsl(var(--surface-soft)/0.28)] px-3 py-2 text-xs text-muted-foreground">
                Uses timezone <span className="font-medium text-foreground">{scheduleTimezone}</span>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="grid grid-cols-1 gap-3 lg:grid-cols-[minmax(0,220px)_minmax(0,1fr)] lg:items-end">
                <div className="space-y-2">
                  <label className="block text-sm font-semibold">At time</label>
                  <Input
                    type="time"
                    value={scheduleTimeOfDay}
                    onChange={(event) => setScheduleTimeOfDay(event.target.value)}
                    className="h-10"
                  />
                </div>
                <div className="rounded-[14px] border border-border/70 bg-[hsl(var(--surface-soft)/0.28)] px-3 py-2 text-xs text-muted-foreground">
                  Triggers in timezone <span className="font-medium text-foreground">{scheduleTimezone}</span>
                </div>
              </div>

              {scheduleCadenceKind === 'weekly' ? (
                <div className="space-y-2">
                  <label className="block text-sm font-semibold">Weekdays</label>
                  <div className="flex flex-wrap gap-2">
                    {SCHEDULE_WEEKDAYS.map((weekday) => (
                      <OptionChipButton
                        key={weekday.value}
                        active={scheduleWeekdays.includes(weekday.value)}
                        onClick={() => toggleScheduleWeekday(weekday.value)}
                      >
                        {weekday.label}
                      </OptionChipButton>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          )}
        </PanelContent>
      </Panel>
    ) : null

  const runActionPanel = (
    <div className="flex flex-wrap items-center gap-3">
      {optimizerMode === 'manual' && runStatus && (
        <div className="rounded-[12px] border border-border/70 bg-[hsl(var(--surface-soft)/0.34)] px-3 py-2 text-xs text-muted-foreground">
          Status: <span className="font-medium text-foreground">{runStatus}</span>
        </div>
      )}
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
        className="min-h-[44px] flex-1 shadow-[0_10px_22px_hsl(var(--shadow)/0.2)] hover:translate-y-0 hover:brightness-100"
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
      {optimizerMode === 'manual' && isRunning && <Button onClick={handleCancel} variant="outline" size="md">Cancel</Button>}
    </div>
  )

  const compactScopeRows = scopeSummaryRows.filter(
    (row) => row.label !== 'Strategy' && row.label !== 'Total jobs'
  )

  const compactSummaryStrip = compactScopeRows.length > 0 ? (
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
      Estimated {formatPresetCount(optimizerSpaceEstimate.inputCombinations)} combinations x {formatPresetCount(optimizerSpaceEstimate.marketSlots)} slots = {formatPresetCount(optimizerSpaceEstimate.totalConfigs)} configs. {optimizerSpaceTopContributors ? `Main contributors: ${optimizerSpaceTopContributors}` : ''}
    </div>
  ) : (
    <div className="rounded-[14px] border border-border/70 bg-[hsl(var(--surface-soft)/0.35)] px-3 py-2 text-xs text-muted-foreground">
      {optimizerSpaceTopContributors ? `Main contributors: ${optimizerSpaceTopContributors}` : 'Grid size looks valid.'}
    </div>
  )

  const estimatedScopeSummary =
    optimizerSpaceEstimate.marketSlots === 1n
      ? '1 symbol x 1 timeframe'
      : `${selectedSymbols.length} symbols x ${selectedTimeframes.length} timeframes`

  const launchReviewPanel = (
    <div className="shrink-0 border-t border-border/70 bg-[hsl(var(--panel-bg))] px-4 pb-4 pt-3">
      <div className="rounded-[16px] border border-border/80 bg-[hsl(var(--panel-bg)/0.98)] shadow-[0_-10px_20px_hsl(var(--shadow)/0.1)]">
        <div className="space-y-3 px-4 py-3">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
            <span className="text-muted-foreground">
              {optimizerMode === 'schedule' ? 'Scheduled workload' : 'Estimated workload'}
            </span>
            <span className="text-lg font-semibold text-foreground">
              {formatPresetCount(optimizerSpaceEstimate.totalConfigs)}
            </span>
            <span className="text-muted-foreground">configs</span>
            <span className="text-muted-foreground/75">
              from {formatPresetCount(optimizerSpaceEstimate.inputCombinations)} combinations x {formatPresetCount(optimizerSpaceEstimate.marketSlots)} slot{optimizerSpaceEstimate.marketSlots === 1n ? '' : 's'}
            </span>
          </div>
          <div className="text-xs text-muted-foreground">{estimatedScopeSummary}</div>
          {optimizerSpaceTopContributors ? (
            <div
              className="truncate text-[11px] text-muted-foreground/80"
              title={`Main contributors: ${optimizerSpaceTopContributors}`}
            >
              Main contributors: {optimizerSpaceTopContributors}
            </div>
          ) : null}
          {preflightNotice}
          {((optimizerMode === 'schedule' ? scheduleError : error || runError)) && (
            <div className="rounded-[14px] border border-[hsl(var(--tv-red)/0.4)] bg-[hsl(var(--tv-red)/0.15)] p-3 text-sm text-[hsl(var(--tv-red))]">
              {optimizerMode === 'schedule' ? scheduleError : error ?? runError}
            </div>
          )}
          {compactSummaryStrip}
          {runActionPanel}
        </div>
      </div>
    </div>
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
          <Button
            variant="outline"
            size="sm"
            onClick={handleStartNewGrid}
            disabled={isLoadingInputs || inputSchema.length === 0}
          >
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

  const body = (
    <>
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-[hsl(var(--shadow)/0.72)] px-4 py-6" onClick={onClose}>
        <div className="w-[min(1100px,96vw)] max-h-[92vh]" onClick={(event) => event.stopPropagation()}>
            <Panel className="flex max-h-[92vh] flex-col overflow-hidden">
            <PanelHeader className="border-b border-border/70 px-5 py-4">
              <div className="min-w-0">
                <PanelTitle>
                  {optimizerMode === 'schedule'
                    ? editingScheduleId
                      ? 'Edit Optimizer Schedule'
                      : 'New Optimizer Schedule'
                    : 'New Optimizer Run'}
                </PanelTitle>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-border/70 text-muted-foreground transition hover:border-border hover:bg-[hsl(var(--surface-soft)/0.45)] hover:text-foreground"
                aria-label="Close optimizer run modal"
              >
                <X size={16} />
              </button>
            </PanelHeader>
            <PanelContent className="flex min-h-0 flex-1 flex-col overflow-hidden px-4 pt-4 pb-4">
              <div className="shrink-0 space-y-4">
                <Panel className="rounded-[16px]">
                  <PanelContent className="px-5 py-4">
                    <div className="inline-flex rounded-[14px] border border-border/80 bg-[hsl(var(--surface-soft)/0.36)] p-1">
                      <OptionChipButton
                        active={optimizerMode === 'manual'}
                        onClick={() => setOptimizerMode('manual')}
                        className="min-w-[140px] rounded-[10px]"
                      >
                        Manual run
                      </OptionChipButton>
                      <OptionChipButton
                        active={optimizerMode === 'schedule'}
                        onClick={() => setOptimizerMode('schedule')}
                        className="min-w-[160px] rounded-[10px]"
                      >
                        Flexible scheduler
                      </OptionChipButton>
                    </div>
                  </PanelContent>
                </Panel>

                <Panel className="rounded-[16px]">
                  <PanelContent className="space-y-2 px-5 py-4">
                    <div className="text-sm font-semibold">Strategy source</div>
                    <div ref={strategyMenu.containerRef} className="relative">
                      <button
                        type="button"
                        ref={strategyMenu.triggerRef}
                        onClick={() => strategyMenu.setOpen((prev) => !prev)}
                        className="flex h-10 w-full items-center justify-between rounded-[12px] border border-border/85 bg-[hsl(var(--surface-soft)/0.72)] px-3.5 text-sm"
                        aria-expanded={strategyMenu.open}
                      >
                        <span className="truncate">{selectedStrategy?.name ?? 'Select a strategy'}</span>
                        <ChevronDown size={16} className="text-muted-foreground" />
                      </button>
                      <Popover menu={strategyMenu}>
                        <div className="max-h-60 overflow-auto py-1">
                          {strategies.map((strategy) => (
                            <button
                              key={strategy.id}
                              type="button"
                              onClick={() => {
                                setSelectedStrategyId(strategy.id)
                                strategyMenu.setOpen(false)
                              }}
                              className={`w-full px-3 py-2 text-left text-sm transition ${
                                strategy.id === selectedStrategyId
                                  ? 'bg-[hsl(var(--surface-soft)/0.45)]'
                                  : 'hover:bg-[hsl(var(--surface-soft)/0.35)]'
                              }`}
                            >
                              {strategy.name}
                            </button>
                          ))}
                        </div>
                      </Popover>
                    </div>
                  </PanelContent>
                </Panel>

                {schedulerControlsPanel}

                {executionControlsPanel}

                <Panel className="rounded-[16px]">
                  <PanelContent className="space-y-4 px-5 py-4">
                    <div className="space-y-2">
                      <label className="block text-sm font-semibold">Symbols</label>
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex min-h-[36px] flex-wrap items-center gap-2 text-xs">
                          {selectedSymbols.length === 0 ? (
                            <span className="text-muted-foreground">No symbols selected</span>
                          ) : (
                            selectedSymbols.map((symbol) => (
                              <span
                                key={symbol}
                                className="rounded-[12px] border border-border/75 bg-secondary/50 px-2.5 py-1"
                              >
                                {symbol}
                              </span>
                            ))
                          )}
                        </div>
                        <Button
                          type="button"
                          variant="secondary"
                          size="md"
                          className="h-9 px-3 text-sm"
                          onClick={() => setShowSymbolModal(true)}
                        >
                          Select
                        </Button>
                      </div>
                    </div>
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-3">
                        <label className="block text-sm font-semibold">Timeframes</label>
                        <div className="flex items-center gap-3">
                          <button
                            type="button"
                            onClick={() => setSelectedTimeframes(availableTimeframes)}
                            className="text-[11px] font-medium text-foreground transition hover:text-primary"
                          >
                            All
                          </button>
                          <button
                            type="button"
                            onClick={() => setSelectedTimeframes([])}
                            className="text-[11px] font-medium text-muted-foreground transition hover:text-foreground"
                          >
                            Clear
                          </button>
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {availableTimeframes.map((timeframe) => {
                          const selected = selectedTimeframes.includes(timeframe)
                          return (
                            <OptionChipButton
                              key={timeframe}
                              onClick={() => toggleTimeframe(timeframe)}
                              active={selected}
                            >
                              {timeframe}
                            </OptionChipButton>
                          )
                        })}
                      </div>
                    </div>
                  </PanelContent>
                </Panel>

                <Panel className="rounded-[16px]">
                  <PanelContent className="space-y-3 px-5 py-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="text-sm font-semibold">
                        {optimizerMode === 'schedule' ? 'Scan depth' : 'Date range'}
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {optimizerMode === 'schedule'
                          ? SCHEDULE_LOOKBACK_PRESETS.map((preset) => (
                              <OptionChipButton
                                key={preset.id}
                                onClick={() => applyScheduleLookbackPreset(preset.id)}
                                active={activeScheduleLookbackPreset === preset.id}
                                className="rounded-[12px] px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.14em]"
                              >
                                {preset.label}
                              </OptionChipButton>
                            ))
                          : RANGE_PRESETS.map((preset) => (
                              <OptionChipButton
                                key={preset.id}
                                onClick={() => applyRangePreset(preset.id)}
                                active={false}
                                className="rounded-[12px] px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.14em]"
                              >
                                {preset.label}
                              </OptionChipButton>
                            ))}
                      </div>
                    </div>
                    {optimizerMode === 'schedule' ? (
                      <div className="grid grid-cols-1 gap-3 lg:grid-cols-[minmax(0,160px)_minmax(0,180px)_minmax(0,1fr)] lg:items-end">
                        <div className="space-y-2">
                          <label className="block text-sm font-semibold">Depth</label>
                          {renderSpinEdit(
                            scheduleLookbackAmount,
                            (next) => setScheduleLookbackAmount(Math.max(1, Math.trunc(next))),
                            {
                              min: 1,
                              step: 1,
                              fallbackValue: 1,
                              className: 'w-full',
                            }
                          )}
                        </div>
                        <div className="space-y-2">
                          <label className="block text-sm font-semibold">Unit</label>
                          <Select
                            value={scheduleLookbackUnit}
                            onChange={(event) => setScheduleLookbackUnit(event.target.value as OptimizerRelativeRangeUnit)}
                            className="h-10"
                          >
                            {LOOKBACK_UNIT_OPTIONS.map((option) => (
                              <option key={option.value} value={option.value}>
                                {option.label}
                              </option>
                            ))}
                          </Select>
                        </div>
                        <div className="rounded-[14px] border border-border/70 bg-[hsl(var(--surface-soft)/0.28)] px-3 py-2 text-xs text-muted-foreground">
                          Each scheduled launch scans from the current time back by the selected depth.
                        </div>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                        <DateTimePicker
                          value={rangeFrom}
                          onChange={setRangeFrom}
                          prefixLabel="From"
                          placeholder="Start date & time"
                        />
                        <DateTimePicker
                          value={rangeTo}
                          onChange={setRangeTo}
                          prefixLabel="To"
                          placeholder="End date & time"
                        />
                      </div>
                    )}
                  </PanelContent>
                </Panel>
              </div>

                <Panel className="mt-4 flex min-h-0 flex-1 flex-col overflow-hidden rounded-[16px]">
                <PanelHeader className="flex-row items-center justify-between gap-3 px-4 py-3">
                  <div>
                    <PanelTitle>Parameter grid</PanelTitle>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowParams((prev) => !prev)}
                    className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground"
                  >
                    {isLoadingInputs ? (
                      <Loader2 size={16} className="animate-spin" />
                    ) : showParams ? (
                      <ChevronUp size={16} />
                    ) : (
                      <ChevronDown size={16} />
                    )}
                    {showParams ? 'Hide' : 'Show'}
                  </button>
                </PanelHeader>
                {presetToolbar}
                {showParams ? (
                  <PanelContent className="min-h-0 flex-1 overflow-y-auto border-t border-border px-4 py-3">
                    <div className="space-y-2">
                      {inputSchema.map((input) => {
                        const override = paramOverrides[input.id]
                        const options = buildSelectOptions(input)
                        const inputType = resolveInputParamType(input)
                        const isBoolean = isBooleanInputType(inputType)
                        const numericStep = input.step || (inputType === 'float' || inputType === 'price' ? 0.1 : 1)

                        return (
                          <div key={input.id} className="grid gap-3 rounded-[12px] px-1 py-2 lg:grid-cols-[280px_minmax(0,1fr)] lg:items-center">
                            <div className="min-w-0">
                              <Checkbox
                                checked={override?.enabled ?? false}
                                disabled={!override || override.kind === 'readonly'}
                                onChange={(checked) => setParamEnabled(input.id, checked)}
                                label={input.title || input.id}
                                className="items-center"
                                labelClassName="text-sm font-medium leading-none"
                              />
                            </div>

                            {override?.enabled && override.kind === 'numeric' ? (
                              <div className="grid w-full max-w-[520px] grid-cols-[minmax(0,1fr)_16px_minmax(0,1fr)_28px_minmax(108px,0.9fr)] items-center gap-2 text-sm">
                                {renderSpinEdit(override.min ?? 0, (next) => updateNumericOverride(input.id, 'min', next), {
                                  min: input.min,
                                  max: input.max,
                                  step: numericStep,
                                  fallbackValue: override.min ?? 0,
                                  className: 'w-full',
                                })}
                                <span className="text-xs text-muted-foreground">to</span>
                                {renderSpinEdit(override.max ?? 100, (next) => updateNumericOverride(input.id, 'max', next), {
                                  min: input.min,
                                  max: input.max,
                                  step: numericStep,
                                  fallbackValue: override.max ?? 100,
                                  className: 'w-full',
                                })}
                                <span className="text-xs text-muted-foreground">step</span>
                                {renderSpinEdit(override.step ?? 1, (next) => updateNumericOverride(input.id, 'step', next), {
                                  min: input.step ? Math.min(input.step, override.step ?? input.step) : undefined,
                                  step: numericStep,
                                  fallbackValue: override.step ?? 1,
                                  className: 'w-full',
                                })}
                              </div>
                            ) : null}

                            {override?.enabled && override.kind === 'select' ? (
                              <div className="w-full max-w-[520px]">
                                {isBoolean ? (
                                  <BooleanOptionGroup
                                    selectedValues={override.options ?? []}
                                    onToggle={(option) => toggleSelectOption(input.id, option, true)}
                                    trueLabel={optionLabel(true)}
                                    falseLabel={optionLabel(false)}
                                  />
                                ) : (
                                  <div className="flex flex-wrap items-center gap-2">
                                    {options.map((option) => {
                                      const selected = (override.options ?? []).some(
                                        (item) => optionValueKey(item) === optionValueKey(option)
                                      )
                                      return (
                                        <OptionChipButton
                                          key={optionValueKey(option)}
                                          active={selected}
                                          onClick={() => toggleSelectOption(input.id, option, false)}
                                        >
                                          {optionLabel(option)}
                                        </OptionChipButton>
                                      )
                                    })}
                                  </div>
                                )}
                              </div>
                            ) : null}

                            {!override || override.kind === 'readonly' ? (
                              <div className="w-full max-w-[520px]">
                                <span className="inline-flex items-center rounded-[10px] border border-border/70 bg-[hsl(var(--surface-soft)/0.28)] px-2.5 py-1 text-[11px] text-muted-foreground">
                                  Fixed
                                </span>
                              </div>
                            ) : null}
                          </div>
                        )
                      })}
                    </div>
                  </PanelContent>
                ) : null}
              </Panel>
            </PanelContent>
            {launchReviewPanel}
          </Panel>
        </div>
      </div>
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
    </>
  )

  return createPortal(body, document.body)
}
