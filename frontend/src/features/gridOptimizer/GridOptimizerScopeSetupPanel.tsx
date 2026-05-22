import { useMemo, type Dispatch, type SetStateAction } from 'react'
import type { OptimizerRelativeRangeUnit } from '../../lib/api'
import { useI18n } from '../../i18n'
import { cn } from '../../lib/cn'
import Button from '../../components/ui/Button'
import Select from '../../components/ui/Select'
import type { DateTimePickerComponent, OptimizerModalMode } from './types'
import { OptionChipButton, TinyMetaBadge } from './GridOptimizerBuilderSetupAtoms'
import {
  LOOKBACK_UNIT_OPTIONS,
  RANGE_PRESETS,
  SCHEDULE_LOOKBACK_PRESETS,
  formatListPreview,
  type RangePresetId,
  type ScheduleLookbackPresetId,
} from './gridOptimizerBuilderSetupModel'
import {
  builderFieldLabelClass,
  builderSectionClass,
  type SpinEditRenderer,
} from './gridOptimizerBuilderSetupShared'
import { formatLookbackUnitLabel } from './gridOptimizerI18n'

type GridOptimizerScopeSetupPanelProps = {
  optimizerMode: OptimizerModalMode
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

export default function GridOptimizerScopeSetupPanel({
  optimizerMode,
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
}: GridOptimizerScopeSetupPanelProps) {
  const { t } = useI18n()
  const symbolPreview = useMemo(() => formatListPreview(selectedSymbols, 4), [selectedSymbols])

  const activeScheduleLookbackPreset = SCHEDULE_LOOKBACK_PRESETS.find(
    (preset) => preset.amount === scheduleLookbackAmount && preset.unit === scheduleLookbackUnit,
  )?.id
  const activeRangePreset = useMemo(() => {
    if (!rangeFrom || !rangeTo) return 'all'
    const from = new Date(rangeFrom).getTime()
    const to = new Date(rangeTo).getTime()
    if (!Number.isFinite(from) || !Number.isFinite(to) || to <= from) return null
    const diffMs = to - from
    const toleranceMs = 90_000
    const dayMs = 24 * 60 * 60 * 1000
    if (Math.abs(diffMs - 7 * dayMs) <= toleranceMs) return '1w'
    if (Math.abs(diffMs - 30 * dayMs) <= dayMs) return '1m'
    if (Math.abs(diffMs - 90 * dayMs) <= dayMs) return '3m'
    if (Math.abs(diffMs - 365 * dayMs) <= dayMs) return '1y'
    return null
  }, [rangeFrom, rangeTo])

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
    <section className={cn(builderSectionClass, 'space-y-3')}>
      <div className="grid gap-3 xl:grid-cols-[minmax(0,0.88fr)_minmax(340px,1.12fr)]">
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-3">
            <label className={builderFieldLabelClass}>{t('scan.scope.symbols')}</label>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-9 rounded-[12px] px-3"
              onClick={() => setShowSymbolModal(true)}
            >
              {t('scan.scope.select')}
            </Button>
          </div>
          <div className="flex min-h-[34px] flex-wrap items-center gap-2">
            {symbolPreview.length === 0 ? (
              <span className="text-xs text-muted-foreground">{t('scan.scope.noSymbolsSelected')}</span>
            ) : (
              symbolPreview.map((symbol) => <TinyMetaBadge key={symbol}>{symbol}</TinyMetaBadge>)
            )}
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between gap-3">
            <label className={builderFieldLabelClass}>{t('scan.scope.timeframes')}</label>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setSelectedTimeframes(availableTimeframes)}
                className="text-[11px] font-medium text-foreground transition hover:text-primary"
              >
                {t('common.all')}
              </button>
              <button
                type="button"
                onClick={() => setSelectedTimeframes([])}
                className="text-[11px] font-medium text-muted-foreground transition hover:text-foreground"
              >
                {t('common.clear')}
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

      <div className="space-y-3 border-t border-border/55 pt-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <label className={builderFieldLabelClass}>
            {optimizerMode === 'schedule' ? t('scan.scope.scanDepth') : t('scan.scope.dateRange')}
          </label>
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
                    active={activeRangePreset === preset.id}
                    className="px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.12em]"
                  >
                    {preset.id === 'all' ? t('common.all') : preset.label}
                  </OptionChipButton>
                ))}
          </div>
        </div>

        {optimizerMode === 'schedule' ? (
          <div className="space-y-2.5">
            <div className="grid gap-3 lg:grid-cols-[132px_180px]">
              <div className="space-y-2">
                <label className={builderFieldLabelClass}>{t('scan.scope.depth')}</label>
                {renderSpinEdit(
                  scheduleLookbackAmount,
                  (next) => setScheduleLookbackAmount(Math.max(1, Math.trunc(next))),
                  {
                    min: 1,
                    step: 1,
                    fallbackValue: 1,
                    className: 'h-10 w-full',
                    align: 'right',
                  },
                )}
              </div>
              <div className="space-y-2">
                <label className={builderFieldLabelClass}>{t('scan.scope.unit')}</label>
                <Select
                  value={scheduleLookbackUnit}
                  onChange={(event) => setScheduleLookbackUnit(event.target.value as OptimizerRelativeRangeUnit)}
                  className="h-10"
                >
                  {LOOKBACK_UNIT_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {formatLookbackUnitLabel(t, option.value)}
                    </option>
                  ))}
                </Select>
              </div>
            </div>
            <div className="text-xs text-muted-foreground">{t('scan.scope.scheduleDepthHelp')}</div>
          </div>
        ) : (
          <div className="grid gap-3 lg:grid-cols-2">
            <DateTimePicker
              value={rangeFrom}
              onChange={setRangeFrom}
              prefixLabel={t('scan.scope.from')}
              placeholder={t('scan.scope.startDateTime')}
            />
            <DateTimePicker
              value={rangeTo}
              onChange={setRangeTo}
              prefixLabel={t('scan.scope.to')}
              placeholder={t('scan.scope.endDateTime')}
            />
          </div>
        )}
      </div>
    </section>
  )
}
