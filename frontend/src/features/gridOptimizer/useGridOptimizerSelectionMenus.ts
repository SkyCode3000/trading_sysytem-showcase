import type { SetStateAction } from 'react'
import { useState, useMemo, useEffect, useRef, useCallback } from 'react'
import type {
  GridOptimizeRequest,
  OptimizerAdaptiveQualityPolicy,
  OptimizerExecutionMode,
  OptimizerRelativeRangeUnit,
  OptimizerSchedule,
} from '../../lib/api'
import {
  loadSymbols,
  loadTimeframes,
  peekCachedSymbols,
  peekCachedTimeframes,
} from '../../lib/marketMetadata'
import { readUserSettings, updateUserSettings } from '../../lib/userSettings'
import { loadScriptsByIds } from '../../lib/scriptCatalog'
import {
  DEFAULT_SYMBOLS,
  DEFAULT_TIMEFRAMES,
  toLocalDateInput,
} from './utils'

type ScriptOption = {
  id: string
  name: string
}

type OptimizerMode = 'manual' | 'schedule'
type ScheduleCadenceKind = 'interval' | 'daily' | 'weekly'
const DEFAULT_SCHEDULE_LOOKBACK_AMOUNT = 1
const DEFAULT_SCHEDULE_LOOKBACK_UNIT: OptimizerRelativeRangeUnit = 'day'
const HOUR_MS = 60 * 60 * 1000
const DAY_MS = 24 * HOUR_MS

const inferScheduleLookbackFromRequest = (
  request?: GridOptimizeRequest | null
): { amount: number; unit: OptimizerRelativeRangeUnit } => {
  const lookback = request?.lookback
  if (
    lookback &&
    Number.isFinite(lookback.amount) &&
    lookback.amount > 0 &&
    (lookback.unit === 'hour' ||
      lookback.unit === 'day' ||
      lookback.unit === 'week' ||
      lookback.unit === 'month')
  ) {
    return {
      amount: Math.max(1, Math.trunc(lookback.amount)),
      unit: lookback.unit,
    }
  }

  const from = request?.range?.from
  const to = request?.range?.to
  if (typeof from !== 'number' || typeof to !== 'number' || to <= from) {
    return {
      amount: DEFAULT_SCHEDULE_LOOKBACK_AMOUNT,
      unit: DEFAULT_SCHEDULE_LOOKBACK_UNIT,
    }
  }

  const diffMs = to - from
  const roundedMonths = Math.round(diffMs / (30 * DAY_MS))
  if (roundedMonths >= 1 && Math.abs(diffMs - roundedMonths * 30 * DAY_MS) <= 12 * HOUR_MS) {
    return { amount: roundedMonths, unit: 'month' }
  }

  const roundedWeeks = Math.round(diffMs / (7 * DAY_MS))
  if (roundedWeeks >= 1 && Math.abs(diffMs - roundedWeeks * 7 * DAY_MS) <= 6 * HOUR_MS) {
    return { amount: roundedWeeks, unit: 'week' }
  }

  const roundedDays = Math.round(diffMs / DAY_MS)
  if (roundedDays >= 1 && Math.abs(diffMs - roundedDays * DAY_MS) <= HOUR_MS) {
    return { amount: roundedDays, unit: 'day' }
  }

  return {
    amount: Math.max(1, Math.round(diffMs / HOUR_MS)),
    unit: 'hour',
  }
}

export default function useGridOptimizerSelectionMenus({
  initialScriptId,
  scripts,
}: {
  initialScriptId?: string | null
  scripts: ScriptOption[]
}) {
  const [availableSymbols, setAvailableSymbols] = useState<string[]>(
    () => peekCachedSymbols() ?? DEFAULT_SYMBOLS
  )
  const [availableTimeframes, setAvailableTimeframes] = useState<string[]>(
    () => peekCachedTimeframes() ?? DEFAULT_TIMEFRAMES
  )
  const [selectedSymbols, setSelectedSymbols] = useState<string[]>([DEFAULT_SYMBOLS[0] ?? 'BTCUSDT'])
  const [selectedTimeframes, setSelectedTimeframes] = useState<string[]>([DEFAULT_TIMEFRAMES[3] ?? DEFAULT_TIMEFRAMES[0] ?? '1h'])
  const [showSymbolModal, setShowSymbolModal] = useState(false)
  const [symbolDraft, setSymbolDraft] = useState<string[]>([])
  const [topK, setTopK] = useState(20)
  const [sortBy, setSortBy] = useState('total_return')
  const [execMode, setExecModeState] = useState<OptimizerExecutionMode>('gpu_fast')
  const [adaptiveQuality, setAdaptiveQuality] = useState<OptimizerAdaptiveQualityPolicy>('off')
  const [execModeTouched, setExecModeTouched] = useState(false)
  const [showParams, setShowParams] = useState(true)
  const [rangeFrom, setRangeFrom] = useState<string>('')
  const [rangeTo, setRangeTo] = useState<string>('')
  const initialScriptIdRef = useRef<string | null>(
    initialScriptId ??
      readUserSettings().scanWorkspace?.lastOpenedScriptId ??
      readUserSettings().lastOpenedScriptId ??
      null
  )
  const [selectedScriptId, setSelectedScriptIdState] = useState<string | null>(
    () => initialScriptIdRef.current
  )
  const [selectedScriptOption, setSelectedScriptOption] = useState<ScriptOption | null>(null)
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
  const [scheduleLookbackAmount, setScheduleLookbackAmount] = useState(DEFAULT_SCHEDULE_LOOKBACK_AMOUNT)
  const [scheduleLookbackUnit, setScheduleLookbackUnit] =
    useState<OptimizerRelativeRangeUnit>(DEFAULT_SCHEDULE_LOOKBACK_UNIT)

  const pendingScriptExecModeRef = useRef<OptimizerExecutionMode | null>(null)

  const selectedScript = useMemo(
    () =>
      scripts.find((item) => item.id === selectedScriptId) ??
      (selectedScriptOption?.id === selectedScriptId ? selectedScriptOption : null),
    [selectedScriptId, selectedScriptOption, scripts]
  )
  const setSelectedScriptId = useCallback((scriptId: string, script?: ScriptOption) => {
    setSelectedScriptIdState(scriptId)
    if (script) {
      setSelectedScriptOption(script)
    }
    updateUserSettings({
      scanWorkspace: {
        lastOpenedScriptId: scriptId,
      },
    })
  }, [])

  useEffect(() => {
    if (!initialScriptId || initialScriptId === selectedScriptId) return
    const script = scripts.find((item) => item.id === initialScriptId)
    setSelectedScriptId(initialScriptId, script)
  }, [initialScriptId, scripts, selectedScriptId, setSelectedScriptId])

  useEffect(() => {
    if (selectedScriptId) return
    if (scripts.length > 0) setSelectedScriptId(scripts[0].id, scripts[0])
  }, [selectedScriptId, setSelectedScriptId, scripts])

  useEffect(() => {
    if (!selectedScriptId || selectedScript) return
    let cancelled = false
    void loadScriptsByIds([selectedScriptId])
      .then((items) => {
        if (cancelled) return
        const restored = items[0]
        if (restored) {
          setSelectedScriptOption({ id: restored.id, name: restored.name })
        }
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [selectedScript, selectedScriptId])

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

  useEffect(() => {
    loadSymbols({ maxAgeMs: 5 * 60 * 1000 })
      .then((symbols) => {
        if (symbols.length > 0) {
          setAvailableSymbols(symbols)
        }
      })
      .catch(() => {})
  }, [])

  useEffect(() => {
    loadTimeframes({ maxAgeMs: 5 * 60 * 1000 })
      .then((timeframes) => {
        if (timeframes.length > 0) {
          setAvailableTimeframes(timeframes)
        }
      })
      .catch(() => {})
  }, [])

  useEffect(() => {
    if (availableSymbols.length === 0) return
    setSelectedSymbols((prev) => {
      const filtered = prev.filter((symbol) => availableSymbols.includes(symbol))
      return filtered.length > 0 ? filtered : [availableSymbols[0]]
    })
  }, [availableSymbols])

  useEffect(() => {
    if (availableTimeframes.length === 0) return
    setSelectedTimeframes((prev) => {
      const filtered = prev.filter((tf) => availableTimeframes.includes(tf))
      return filtered.length > 0 ? filtered : [availableTimeframes[0]]
    })
  }, [availableTimeframes])

  useEffect(() => {
    if (!showSymbolModal) return
    setSymbolDraft(selectedSymbols)
  }, [showSymbolModal, selectedSymbols])

  const toggleDraftSymbol = useCallback((symbol: string) => {
    setSymbolDraft((prev) => prev.includes(symbol) ? prev.filter((s) => s !== symbol) : [...prev, symbol])
  }, [])
  const normalizeExecMode = useCallback((value: string | undefined | null): OptimizerExecutionMode => {
    if (value === 'cpu' || value === 'cpu_adaptive' || value === 'gpu_fast' || value === 'gpu_full_parity') return value
    return 'gpu_fast'
  }, [])
  const setExecMode = useCallback((value: SetStateAction<OptimizerExecutionMode>) => {
    setExecModeTouched(true)
    setExecModeState(value)
  }, [])
  const setExecModeAuto = useCallback((value: SetStateAction<OptimizerExecutionMode>) => {
    setExecModeState(value)
  }, [])
  const handleConfirmSymbols = useCallback(() => {
    setSelectedSymbols(symbolDraft)
    setShowSymbolModal(false)
  }, [symbolDraft])
  const handleSelectAllSymbols = useCallback(
    () => setSymbolDraft(availableSymbols),
    [availableSymbols]
  )
  const handleClearSymbols = useCallback(() => setSymbolDraft([]), [])
  const toggleTimeframe = useCallback((tf: string) => {
    setSelectedTimeframes((prev) => prev.includes(tf) ? prev.filter((t) => t !== tf) : [...prev, tf])
  }, [])
  const applyRunDraft = useCallback(({
    scriptId,
    request,
  }: {
    scriptId: string
    request: GridOptimizeRequest
  }) => {
    const nextExecMode = normalizeExecMode(request.execution_mode)
    pendingScriptExecModeRef.current =
      scriptId !== selectedScriptId ? nextExecMode : null
    setSelectedScriptId(scriptId)
    setSelectedSymbols(request.symbols.length > 0 ? request.symbols : [DEFAULT_SYMBOLS[0] ?? 'BTCUSDT'])
    setSelectedTimeframes(
      request.timeframes.length > 0
        ? request.timeframes
        : [DEFAULT_TIMEFRAMES[3] ?? DEFAULT_TIMEFRAMES[0] ?? '1h']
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
  }, [normalizeExecMode, selectedScriptId, setSelectedScriptId])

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
      prev.includes(weekday) ? prev.filter((value) => value !== weekday) : [...prev, weekday].sort((lhs, rhs) => lhs - rhs)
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
    applyScheduleDraft,
    toggleScheduleWeekday,
  }
}
