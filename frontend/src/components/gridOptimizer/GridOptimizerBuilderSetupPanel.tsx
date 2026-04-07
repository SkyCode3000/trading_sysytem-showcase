import { ChevronRight } from 'lucide-react'
import { useMemo, useState, type Dispatch, type ReactNode, type SetStateAction } from 'react'
import type { OptimizerExecutionMode, OptimizerRelativeRangeUnit } from '../../lib/api'
import { cn } from '../../lib/cn'
import StrategySearchModal from '../StrategySearchModal'
import Button from '../ui/Button'
import Checkbox from '../ui/Checkbox'
import Input from '../ui/Input'
import Select from '../ui/Select'
import type { DateTimePickerComponent, GpuModeStatus, OptimizerModalMode, ScheduleCadenceKind } from './types'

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

type SpinEditOptions = {
  min?: number
  max?: number
  step?: number
  fallbackValue?: number
  className?: string
  align?: 'left' | 'center' | 'right'
}

type StrategyOption = { id: string; name: string; code: string }

type GridOptimizerBuilderSetupPanelProps = {
  strategies: StrategyOption[]
  selectedStrategyId: string | null
  selectedStrategy: StrategyOption | null
  setSelectedStrategyId: (strategyId: string) => void
  execModes: Array<{ value: OptimizerExecutionMode; label: string; description: string; disabled: boolean }>
  execMode: OptimizerExecutionMode
  setExecMode: Dispatch<SetStateAction<OptimizerExecutionMode>>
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
  renderSpinEdit: (
    value: number,
    onChange: (next: number) => void,
    options?: SpinEditOptions
  ) => ReactNode
  formatDateInputValue: (value: Date) => string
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
        'inline-flex items-center justify-center rounded-[11px] border px-3 py-1.5 text-xs font-medium transition',
        active
          ? 'border-primary/35 bg-primary/12 text-primary'
          : 'border-border/80 bg-background/20 text-foreground/84 hover:border-primary/22 hover:text-foreground',
        className,
      )}
    >
      {children}
    </button>
  )
}

function TinyMetaBadge({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-2 rounded-[11px] border border-border/70 bg-[hsl(var(--surface-soft)/0.3)] px-2.5 py-1 text-[11px] text-muted-foreground">
      {children}
    </span>
  )
}

const buildStrategyPreview = (strategy: StrategyOption | null) => {
  if (!strategy) return 'Choose a saved strategy'
  const previewLine = strategy.code
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find((line) => line.length > 0 && !line.startsWith('//'))

  if (!previewLine) return 'Saved strategy'
  return previewLine.length <= 92 ? previewLine : `${previewLine.slice(0, 89)}...`
}

const formatListPreview = (items: string[], maxVisible: number) => {
  if (items.length === 0) return []
  if (items.length <= maxVisible) return items
  return [...items.slice(0, maxVisible), `+${items.length - maxVisible}`]
}

export default function GridOptimizerBuilderSetupPanel({
  strategies,
  selectedStrategyId,
  selectedStrategy,
  setSelectedStrategyId,
  execModes,
  execMode,
  setExecMode,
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
  const [showStrategyModal, setShowStrategyModal] = useState(false)
  const fieldLabelClass = 'block text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground'
  const sectionClass =
    'rounded-[16px] border border-border/70 bg-[hsl(var(--surface-soft)/0.16)] px-4 py-3.5'

  const strategyPreview = useMemo(() => buildStrategyPreview(selectedStrategy), [selectedStrategy])
  const symbolPreview = useMemo(() => formatListPreview(selectedSymbols, 4), [selectedSymbols])

  const activeScheduleLookbackPreset = SCHEDULE_LOOKBACK_PRESETS.find(
    (preset) => preset.amount === scheduleLookbackAmount && preset.unit === scheduleLookbackUnit,
  )?.id

  const applyScheduleLookbackPreset = (presetId: ScheduleLookbackPresetId) => {
    const preset = SCHEDULE_LOOKBACK_PRESETS.find((item) => item.id === presetId)
    if (!preset) return
    setScheduleLookbackAmount(preset.amount)
    setScheduleLookbackUnit(preset.unit)
  }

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

    setRangeFrom(formatDateInputValue(from))
    setRangeTo(formatDateInputValue(to))
  }

  return (
    <>
      <div className="grid shrink-0 gap-3 xl:grid-cols-[minmax(0,1.03fr)_minmax(420px,0.97fr)]">
        <section className={cn(sectionClass, 'space-y-3')}>
          <div className="grid gap-3 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
            <div className="space-y-2">
              <label className={fieldLabelClass}>Strategy</label>
              <button
                type="button"
                onClick={() => setShowStrategyModal(true)}
                className="flex h-[58px] w-full items-center justify-between gap-4 rounded-[14px] border border-border/80 bg-[hsl(var(--surface-soft)/0.36)] px-4 text-left transition hover:border-primary/24 hover:bg-[hsl(var(--surface-soft)/0.5)]"
              >
                <div className="min-w-0">
                  <div className="truncate text-sm font-semibold text-foreground">
                    {selectedStrategy?.name ?? 'Select strategy'}
                  </div>
                  <div className="truncate text-xs text-muted-foreground">{strategyPreview}</div>
                </div>
                <div className="inline-flex h-8 shrink-0 items-center gap-1 rounded-[10px] border border-border/70 bg-background/20 px-2.5 text-[11px] font-medium text-foreground/86">
                  Change
                  <ChevronRight size={14} className="text-muted-foreground" />
                </div>
              </button>
            </div>

            <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_104px_170px]">
              <div className="space-y-2">
                <label className={fieldLabelClass}>Execution mode</label>
                <Select
                  value={execMode}
                  onChange={(event) => setExecMode(event.target.value as OptimizerExecutionMode)}
                  className="h-10"
                >
                  {execModes.map((mode) => (
                    <option key={mode.value} value={mode.value} disabled={mode.disabled}>
                      {mode.label}
                    </option>
                  ))}
                </Select>
              </div>

              <div className="space-y-2">
                <label className={fieldLabelClass}>Top K</label>
                {renderSpinEdit(topK, (next) => setTopK(Math.max(1, Math.trunc(next))), {
                  min: 1,
                  step: 1,
                  fallbackValue: 20,
                  className: 'w-full',
                  align: 'right',
                })}
              </div>

              <div className="space-y-2">
                <label className={fieldLabelClass}>Sort by</label>
                <Select value={sortBy} onChange={(event) => setSortBy(event.target.value)} className="h-10">
                  {sortOptions.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </Select>
              </div>
            </div>
          </div>

          {gpuModeStatus.disabled ? (
            <div className="rounded-[12px] border border-border/70 bg-[hsl(var(--surface-soft)/0.28)] px-3 py-2 text-xs text-muted-foreground">
              <span className="font-semibold uppercase tracking-[0.12em] text-foreground/78">GPU status</span>
              <span className="ml-2">{gpuModeStatus.summary}</span>
            </div>
          ) : null}

          {optimizerMode === 'schedule' ? (
            <div className="space-y-3 rounded-[14px] border border-border/70 bg-[hsl(var(--surface-soft)/0.28)] px-3.5 py-3">
              <div className="flex items-center justify-between gap-3">
                <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                  Scheduler
                </div>
                <Checkbox
                  checked={scheduleEnabled}
                  onChange={setScheduleEnabled}
                  label="Enabled"
                  className="items-center"
                  labelClassName="text-sm font-medium leading-none"
                />
              </div>

              <div className="grid gap-3 lg:grid-cols-[minmax(0,1.1fr)_180px]">
                <div className="space-y-2">
                  <label className={fieldLabelClass}>Schedule name</label>
                  <Input
                    value={scheduleName}
                    onChange={(event) => setScheduleName(event.target.value)}
                    placeholder="Regular optimizer scan"
                    className="h-10"
                  />
                </div>
                <div className="space-y-2">
                  <label className={fieldLabelClass}>Cadence</label>
                  <Select
                    value={scheduleCadenceKind}
                    onChange={(event) => setScheduleCadenceKind(event.target.value as ScheduleCadenceKind)}
                    className="h-10"
                  >
                    <option value="interval">Every interval</option>
                    <option value="daily">Daily</option>
                    <option value="weekly">Weekly</option>
                  </Select>
                </div>
              </div>

              {scheduleCadenceKind === 'interval' ? (
                <div className="grid gap-3 lg:grid-cols-[180px_minmax(0,1fr)] lg:items-end">
                  <div className="space-y-2">
                    <label className={fieldLabelClass}>Every (minutes)</label>
                    {renderSpinEdit(
                      scheduleIntervalMinutes,
                      (next) => setScheduleIntervalMinutes(Math.max(5, Math.trunc(next))),
                      {
                        min: 5,
                        step: 5,
                        fallbackValue: 240,
                        className: 'w-full',
                        align: 'right',
                      },
                    )}
                  </div>
                  <div className="pb-1 text-xs text-muted-foreground">
                    Uses timezone <span className="font-medium text-foreground">{scheduleTimezone}</span>
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="grid gap-3 lg:grid-cols-[180px_minmax(0,1fr)] lg:items-end">
                    <div className="space-y-2">
                      <label className={fieldLabelClass}>At time</label>
                      <Input
                        type="time"
                        value={scheduleTimeOfDay}
                        onChange={(event) => setScheduleTimeOfDay(event.target.value)}
                        className="h-10"
                      />
                    </div>
                    <div className="pb-1 text-xs text-muted-foreground">
                      Triggers in timezone <span className="font-medium text-foreground">{scheduleTimezone}</span>
                    </div>
                  </div>

                  {scheduleCadenceKind === 'weekly' ? (
                    <div className="space-y-2">
                      <label className={fieldLabelClass}>Weekdays</label>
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
            </div>
          ) : null}
        </section>

        <section className={cn(sectionClass, 'space-y-3')}>
          <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-start">
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-3">
                <label className={fieldLabelClass}>Symbols</label>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-9 rounded-[12px] px-3"
                  onClick={() => setShowSymbolModal(true)}
                >
                  Select
                </Button>
              </div>
              <div className="flex min-h-[34px] flex-wrap items-center gap-2">
                {symbolPreview.length === 0 ? (
                  <span className="text-xs text-muted-foreground">No symbols selected</span>
                ) : (
                  symbolPreview.map((symbol) => (
                    <TinyMetaBadge key={symbol}>{symbol}</TinyMetaBadge>
                  ))
                )}
              </div>
            </div>

            <div className="space-y-2 lg:min-w-[220px]">
              <div className="flex items-center justify-between gap-3">
                <label className={fieldLabelClass}>Timeframes</label>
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
                {availableTimeframes.map((timeframe) => (
                  <OptionChipButton
                    key={timeframe}
                    active={selectedTimeframes.includes(timeframe)}
                    onClick={() => toggleTimeframe(timeframe)}
                  >
                    {timeframe}
                  </OptionChipButton>
                ))}
              </div>
            </div>
          </div>

          <div className="space-y-3 rounded-[14px] border border-border/70 bg-[hsl(var(--surface-soft)/0.28)] px-3.5 py-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className={fieldLabelClass}>{optimizerMode === 'schedule' ? 'Scan depth' : 'Date range'}</label>
              <div className="flex flex-wrap items-center gap-2">
                {optimizerMode === 'schedule'
                  ? SCHEDULE_LOOKBACK_PRESETS.map((preset) => (
                      <OptionChipButton
                        key={preset.id}
                        onClick={() => applyScheduleLookbackPreset(preset.id)}
                        active={activeScheduleLookbackPreset === preset.id}
                        className="px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.12em]"
                      >
                        {preset.label}
                      </OptionChipButton>
                    ))
                  : RANGE_PRESETS.map((preset) => (
                      <OptionChipButton
                        key={preset.id}
                        onClick={() => applyRangePreset(preset.id)}
                        active={false}
                        className="px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.12em]"
                      >
                        {preset.label}
                      </OptionChipButton>
                    ))}
              </div>
            </div>

            {optimizerMode === 'schedule' ? (
              <div className="grid gap-3 lg:grid-cols-[136px_176px_minmax(0,1fr)] lg:items-end">
                <div className="space-y-2">
                  <label className={fieldLabelClass}>Depth</label>
                  {renderSpinEdit(
                    scheduleLookbackAmount,
                    (next) => setScheduleLookbackAmount(Math.max(1, Math.trunc(next))),
                    {
                      min: 1,
                      step: 1,
                      fallbackValue: 1,
                      className: 'w-full',
                      align: 'right',
                    },
                  )}
                </div>
                <div className="space-y-2">
                  <label className={fieldLabelClass}>Unit</label>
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
                <div className="pb-1 text-xs text-muted-foreground">
                  Each scheduled launch scans backward from the current time.
                </div>
              </div>
            ) : (
              <div className="grid gap-3 lg:grid-cols-2">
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
          </div>
        </section>
      </div>

      <StrategySearchModal
        open={showStrategyModal}
        strategies={strategies}
        activeStrategyId={selectedStrategyId}
        onSelect={setSelectedStrategyId}
        onClose={() => setShowStrategyModal(false)}
      />
    </>
  )
}
