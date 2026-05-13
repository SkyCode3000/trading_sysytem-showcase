import type { SetStateAction } from 'react'
import { useState, useEffect, useRef, useCallback } from 'react'
import type {
  GridOptimizeRequest,
  OptimizerAdaptiveQualityPolicy,
  OptimizerExecutionMode,
  OptimizerRelativeRangeUnit,
  OptimizerSchedule,
} from '../../lib/api'
import {
  DEFAULT_SYMBOLS,
  DEFAULT_TIMEFRAMES,
  toLocalDateInput,
} from './utils'
import {
  DEFAULT_SCHEDULE_LOOKBACK_AMOUNT,
  DEFAULT_SCHEDULE_LOOKBACK_UNIT,
  inferScheduleLookbackFromRequest,
  normalizeOptimizerExecutionMode,
  type OptimizerMode,
  type ScheduleCadenceKind,
  type ScriptOption,
} from './gridOptimizerSelectionModel'
import useGridOptimizerMarketSelection from './useGridOptimizerMarketSelection'
import useGridOptimizerScriptSelection from './useGridOptimizerScriptSelection'

const buildDefaultManualRange = () => {
  const to = new Date()
  to.setSeconds(0, 0)
  const from = new Date(to)
  from.setDate(from.getDate() - 7)
  return {
    from: toLocalDateInput(from.getTime()),
    to: toLocalDateInput(to.getTime()),
  }
}

export default function useGridOptimizerSelectionMenus({
  initialScriptId,
  onSelectedScriptChange,
  scripts,
}: {
  initialScriptId?: string | null
  onSelectedScriptChange?: (scriptId: string) => void
  scripts: ScriptOption[]
}) {
  const {
    availableSymbols,
    availableTimeframes,
    handleClearSymbols,
    handleConfirmSymbols,
    handleSelectAllSymbols,
    selectedSymbols,
    selectedTimeframes,
    setSelectedSymbols,
    setSelectedTimeframes,
    setShowSymbolModal,
    setSymbolDraft,
    showSymbolModal,
    symbolDraft,
    toggleDraftSymbol,
    toggleTimeframe,
  } = useGridOptimizerMarketSelection()
  const [topK, setTopK] = useState(20)
  const [sortBy, setSortBy] = useState('total_return')
  const [execMode, setExecModeState] = useState<OptimizerExecutionMode>('gpu_fast')
  const [adaptiveQuality, setAdaptiveQuality] = useState<OptimizerAdaptiveQualityPolicy>('off')
  const [execModeTouched, setExecModeTouched] = useState(false)
  const [showParams, setShowParams] = useState(true)
  const [initialManualRange] = useState(buildDefaultManualRange)
  const [rangeFrom, setRangeFrom] = useState<string>(initialManualRange.from)
  const [rangeTo, setRangeTo] = useState<string>(initialManualRange.to)
  const { selectedScript, selectedScriptId, setSelectedScriptId } =
    useGridOptimizerScriptSelection({ initialScriptId, onSelectedScriptChange, scripts })
  const [isRunModalOpen, setIsRunModalOpen] = useState(false)
  const [optimizerMode, setOptimizerMode] = useState<OptimizerMode>('manual')
  const [editingScheduleId, setEditingScheduleId] = useState<string | null>(null)
  const [scheduleName, setScheduleName] = useState('')
  const [scheduleEnabled, setScheduleEnabled] = useState(true)
  const [scheduleTimezone, setScheduleTimezone] = useState(
    () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
  )
  const [scheduleCadenceKind, setScheduleCadenceKind] = useState<ScheduleCadenceKind>('interval')
  const [scheduleIntervalMinutes, setScheduleIntervalMinutes] = useState(240)
  const [scheduleTimeOfDay, setScheduleTimeOfDay] = useState('09:00')
  const [scheduleWeekdays, setScheduleWeekdays] = useState<number[]>([1, 2, 3, 4, 5])
  const [scheduleLookbackAmount, setScheduleLookbackAmount] = useState(
    DEFAULT_SCHEDULE_LOOKBACK_AMOUNT,
  )
  const [scheduleLookbackUnit, setScheduleLookbackUnit] =
    useState<OptimizerRelativeRangeUnit>(DEFAULT_SCHEDULE_LOOKBACK_UNIT)

  const pendingScriptExecModeRef = useRef<OptimizerExecutionMode | null>(null)

  useEffect(() => {
    if (!selectedScriptId) return
    const pendingExecMode = pendingScriptExecModeRef.current
    if (pendingExecMode) {
      setExecModeTouched(true)
      setExecModeState(pendingExecMode)
      pendingScriptExecModeRef.current = null
      return
    }
    setExecModeTouched(false)
    setExecModeState('gpu_fast')
  }, [selectedScriptId])

  const setExecMode = useCallback((value: SetStateAction<OptimizerExecutionMode>) => {
    setExecModeTouched(true)
    setExecModeState(value)
  }, [])
  const setExecModeAuto = useCallback((value: SetStateAction<OptimizerExecutionMode>) => {
    setExecModeState(value)
  }, [])
  const applyRunDraft = useCallback(({
    scriptId,
    request,
  }: {
    scriptId: string
    request: GridOptimizeRequest
  }) => {
    const nextExecMode = normalizeOptimizerExecutionMode(request.execution_mode)
    pendingScriptExecModeRef.current =
      scriptId !== selectedScriptId ? nextExecMode : null
    setSelectedScriptId(scriptId)
    setSelectedSymbols(
      request.symbols.length > 0 ? request.symbols : [DEFAULT_SYMBOLS[0] ?? 'BTCUSDT'],
    )
    setSelectedTimeframes(
      request.timeframes.length > 0
        ? request.timeframes
        : [DEFAULT_TIMEFRAMES[3] ?? DEFAULT_TIMEFRAMES[0] ?? '1h'],
    )
    setSymbolDraft(request.symbols)
    setTopK(request.top_k ?? 20)
    setSortBy(request.sort_by ?? 'total_return')
    setAdaptiveQuality(request.adaptive_quality ?? 'off')
    setExecModeTouched(true)
    setExecModeState(nextExecMode)
    setRangeFrom(request.range?.from ? toLocalDateInput(request.range.from) : '')
    setRangeTo(request.range?.to ? toLocalDateInput(request.range.to) : '')
    const inferredLookback = inferScheduleLookbackFromRequest(request)
    setScheduleLookbackAmount(inferredLookback.amount)
    setScheduleLookbackUnit(inferredLookback.unit)
    setShowParams(true)
    setShowSymbolModal(false)
  }, [
    selectedScriptId,
    setSelectedScriptId,
    setSelectedSymbols,
    setSelectedTimeframes,
    setShowSymbolModal,
    setSymbolDraft,
  ])

  const resetScheduleDraft = useCallback((mode: OptimizerMode = 'manual') => {
    setOptimizerMode(mode)
    setEditingScheduleId(null)
    setScheduleName(selectedScript?.name ? `${selectedScript.name} scan plan` : 'Scan plan')
    setScheduleEnabled(true)
    setScheduleTimezone(Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC')
    setScheduleCadenceKind('interval')
    setScheduleIntervalMinutes(240)
    setScheduleTimeOfDay('09:00')
    setScheduleWeekdays([1, 2, 3, 4, 5])
    setScheduleLookbackAmount(DEFAULT_SCHEDULE_LOOKBACK_AMOUNT)
    setScheduleLookbackUnit(DEFAULT_SCHEDULE_LOOKBACK_UNIT)
  }, [selectedScript])

  const resetManualRange = useCallback(() => {
    const nextRange = buildDefaultManualRange()
    setRangeFrom(nextRange.from)
    setRangeTo(nextRange.to)
  }, [])

  const applyScheduleDraft = useCallback((schedule: OptimizerSchedule) => {
    setOptimizerMode('schedule')
    setEditingScheduleId(schedule.id)
    setScheduleName(schedule.name)
    setScheduleEnabled(schedule.enabled)
    setScheduleTimezone(schedule.timezone || 'UTC')
    setAdaptiveQuality(schedule.request.adaptive_quality ?? 'off')
    if (schedule.cadence.type === 'interval') {
      setScheduleCadenceKind('interval')
      setScheduleIntervalMinutes(schedule.cadence.every_minutes)
    } else if (schedule.cadence.type === 'daily') {
      setScheduleCadenceKind('daily')
      setScheduleTimeOfDay(
        `${String(schedule.cadence.hour).padStart(2, '0')}:${String(schedule.cadence.minute).padStart(2, '0')}`
      )
    } else {
      setScheduleCadenceKind('weekly')
      setScheduleWeekdays(schedule.cadence.weekdays)
      setScheduleTimeOfDay(
        `${String(schedule.cadence.hour).padStart(2, '0')}:${String(schedule.cadence.minute).padStart(2, '0')}`
      )
    }
    const inferredLookback = inferScheduleLookbackFromRequest(schedule.request)
    setScheduleLookbackAmount(inferredLookback.amount)
    setScheduleLookbackUnit(inferredLookback.unit)
  }, [])

  const toggleScheduleWeekday = useCallback((weekday: number) => {
    setScheduleWeekdays((prev) =>
      prev.includes(weekday)
        ? prev.filter((value) => value !== weekday)
        : [...prev, weekday].sort((lhs, rhs) => lhs - rhs),
    )
  }, [])

  return {
    availableSymbols,
    availableTimeframes,
    selectedSymbols,
    setSelectedSymbols,
    selectedTimeframes,
    setSelectedTimeframes,
    showSymbolModal,
    setShowSymbolModal,
    symbolDraft,
    setSymbolDraft,
    topK,
    setTopK,
    sortBy,
    setSortBy,
    adaptiveQuality,
    setAdaptiveQuality,
    execMode,
    setExecMode,
    setExecModeAuto,
    execModeTouched,
    showParams,
    setShowParams,
    rangeFrom,
    setRangeFrom,
    rangeTo,
    setRangeTo,
    optimizerMode,
    setOptimizerMode,
    editingScheduleId,
    setEditingScheduleId,
    scheduleName,
    setScheduleName,
    scheduleEnabled,
    setScheduleEnabled,
    scheduleTimezone,
    setScheduleTimezone,
    scheduleCadenceKind,
    setScheduleCadenceKind,
    scheduleIntervalMinutes,
    setScheduleIntervalMinutes,
    scheduleTimeOfDay,
    setScheduleTimeOfDay,
    scheduleWeekdays,
    setScheduleWeekdays,
    scheduleLookbackAmount,
    setScheduleLookbackAmount,
    scheduleLookbackUnit,
    setScheduleLookbackUnit,
    selectedScriptId,
    setSelectedScriptId,
    isRunModalOpen,
    setIsRunModalOpen,
    selectedScript,
    toggleDraftSymbol,
    handleConfirmSymbols,
    handleSelectAllSymbols,
    handleClearSymbols,
    toggleTimeframe,
    applyRunDraft,
    resetScheduleDraft,
    resetManualRange,
    applyScheduleDraft,
    toggleScheduleWeekday,
  }
}
