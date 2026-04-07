import type { MutableRefObject, SetStateAction } from 'react'
import { useState, useMemo, useEffect, useRef, useCallback } from 'react'
import type {
  GridOptimizeRequest,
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
import {
  DEFAULT_SYMBOLS,
  DEFAULT_TIMEFRAMES,
  toLocalDateInput,
} from './utils'

type StrategyOption = {
  id: string
  name: string
  code: string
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

const createMenuPosition = (
  trigger: HTMLButtonElement | null,
  estimatedHeight: number
) => {
  if (!trigger) return null
  const rect = trigger.getBoundingClientRect()
  const margin = 8
  const viewportWidth = window.innerWidth
  const width = Math.min(Math.max(rect.width, 220), viewportWidth - margin * 2)
  let left = rect.left
  if (left + width > viewportWidth - margin) left = Math.max(margin, viewportWidth - margin - width)
  if (left < margin) left = margin
  const spaceBelow = window.innerHeight - rect.bottom - margin
  const spaceAbove = rect.top - margin
  let top = rect.bottom + 8
  if (spaceBelow < estimatedHeight && spaceAbove > spaceBelow) {
    top = Math.max(margin, rect.top - estimatedHeight - 8)
  }
  return { top, left, width }
}

export default function useGridOptimizerSelectionMenus({
  strategies,
  currentStrategy,
}: {
  strategies: StrategyOption[]
  currentStrategy: { id: string } | null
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
  const [execModeTouched, setExecModeTouched] = useState(false)
  const [showParams, setShowParams] = useState(true)
  const [rangeFrom, setRangeFrom] = useState<string>('')
  const [rangeTo, setRangeTo] = useState<string>('')
  const [selectedStrategyId, setSelectedStrategyId] = useState<string | null>(null)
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

  const [strategyMenuOpen, setStrategyMenuOpen] = useState(false)
  const [modeMenuOpen, setModeMenuOpen] = useState(false)
  const [sortMenuOpen, setSortMenuOpen] = useState(false)
  const strategyMenuRef = useRef<HTMLDivElement | null>(null)
  const strategyMenuTriggerRef = useRef<HTMLButtonElement | null>(null)
  const strategyMenuPopoverRef = useRef<HTMLDivElement | null>(null)
  const modeMenuRef = useRef<HTMLDivElement | null>(null)
  const modeMenuTriggerRef = useRef<HTMLButtonElement | null>(null)
  const modeMenuPopoverRef = useRef<HTMLDivElement | null>(null)
  const sortMenuRef = useRef<HTMLDivElement | null>(null)
  const sortMenuTriggerRef = useRef<HTMLButtonElement | null>(null)
  const sortMenuPopoverRef = useRef<HTMLDivElement | null>(null)
  const [strategyMenuStyle, setStrategyMenuStyle] = useState<{ top: number; left: number; width: number } | null>(null)
  const [modeMenuStyle, setModeMenuStyle] = useState<{ top: number; left: number; width: number } | null>(null)
  const [sortMenuStyle, setSortMenuStyle] = useState<{ top: number; left: number; width: number } | null>(null)
  const pendingStrategyExecModeRef = useRef<OptimizerExecutionMode | null>(null)

  const selectedStrategy = useMemo(
    () => strategies.find((item) => item.id === selectedStrategyId) ?? null,
    [strategies, selectedStrategyId]
  )
  const updateStrategyMenuPosition = useCallback(() => {
    setStrategyMenuStyle(createMenuPosition(strategyMenuTriggerRef.current, 320))
  }, [])
  const updateModeMenuPosition = useCallback(() => {
    setModeMenuStyle(createMenuPosition(modeMenuTriggerRef.current, 320))
  }, [])
  const updateSortMenuPosition = useCallback(() => {
    setSortMenuStyle(createMenuPosition(sortMenuTriggerRef.current, 320))
  }, [])

  useEffect(() => {
    if (selectedStrategyId) return
    if (currentStrategy?.id) setSelectedStrategyId(currentStrategy.id)
    else if (strategies.length > 0) setSelectedStrategyId(strategies[0].id)
  }, [currentStrategy, selectedStrategyId, strategies])

  useEffect(() => {
    if (!selectedStrategyId) return
    const pendingExecMode = pendingStrategyExecModeRef.current
    if (pendingExecMode) {
      setExecModeTouched(true)
      setExecModeState(pendingExecMode)
      pendingStrategyExecModeRef.current = null
      return
    }
    setExecModeTouched(false)
    setExecModeState('gpu_fast')
  }, [selectedStrategyId])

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

  const bindMenuLifecycle = useCallback((
    open: boolean,
    close: () => void,
    containerRef: MutableRefObject<HTMLDivElement | null>,
    popoverRef: MutableRefObject<HTMLDivElement | null>,
    reposition: () => void,
  ) => {
    if (!open) return undefined
    reposition()
    const handleMouseDown = (event: MouseEvent) => {
      const target = event.target as Node
      if (containerRef.current?.contains(target)) return
      if (popoverRef.current?.contains(target)) return
      close()
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close()
    }
    const handleReposition = () => reposition()
    document.addEventListener('mousedown', handleMouseDown)
    document.addEventListener('keydown', handleKeyDown)
    window.addEventListener('resize', handleReposition)
    window.addEventListener('scroll', handleReposition, true)
    return () => {
      document.removeEventListener('mousedown', handleMouseDown)
      document.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener('resize', handleReposition)
      window.removeEventListener('scroll', handleReposition, true)
    }
  }, [])

  useEffect(() => bindMenuLifecycle(strategyMenuOpen, () => setStrategyMenuOpen(false), strategyMenuRef, strategyMenuPopoverRef, updateStrategyMenuPosition), [bindMenuLifecycle, strategyMenuOpen, updateStrategyMenuPosition])
  useEffect(() => bindMenuLifecycle(modeMenuOpen, () => setModeMenuOpen(false), modeMenuRef, modeMenuPopoverRef, updateModeMenuPosition), [bindMenuLifecycle, modeMenuOpen, updateModeMenuPosition])
  useEffect(() => bindMenuLifecycle(sortMenuOpen, () => setSortMenuOpen(false), sortMenuRef, sortMenuPopoverRef, updateSortMenuPosition), [bindMenuLifecycle, sortMenuOpen, updateSortMenuPosition])

  const toggleDraftSymbol = useCallback((symbol: string) => {
    setSymbolDraft((prev) => prev.includes(symbol) ? prev.filter((s) => s !== symbol) : [...prev, symbol])
  }, [])
  const normalizeExecMode = useCallback((value: string | undefined | null): OptimizerExecutionMode => {
    if (value === 'cpu' || value === 'gpu_fast' || value === 'gpu_full_parity') return value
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
    strategyId,
    request,
  }: {
    strategyId: string
    request: GridOptimizeRequest
  }) => {
    const nextExecMode = normalizeExecMode(request.execution_mode)
    pendingStrategyExecModeRef.current =
      strategyId !== selectedStrategyId ? nextExecMode : null
    setSelectedStrategyId(strategyId)
    setSelectedSymbols(request.symbols.length > 0 ? request.symbols : [DEFAULT_SYMBOLS[0] ?? 'BTCUSDT'])
    setSelectedTimeframes(
      request.timeframes.length > 0
        ? request.timeframes
        : [DEFAULT_TIMEFRAMES[3] ?? DEFAULT_TIMEFRAMES[0] ?? '1h']
    )
    setSymbolDraft(request.symbols)
    setTopK(request.top_k ?? 20)
    setSortBy(request.sort_by ?? 'total_return')
    setExecModeTouched(true)
    setExecModeState(nextExecMode)
    setRangeFrom(request.range?.from ? toLocalDateInput(request.range.from) : '')
    setRangeTo(request.range?.to ? toLocalDateInput(request.range.to) : '')
    const inferredLookback = inferScheduleLookbackFromRequest(request)
    setScheduleLookbackAmount(inferredLookback.amount)
    setScheduleLookbackUnit(inferredLookback.unit)
    setShowParams(true)
    setShowSymbolModal(false)
  }, [normalizeExecMode, selectedStrategyId])

  const resetScheduleDraft = useCallback((mode: OptimizerMode = 'manual') => {
    setOptimizerMode(mode)
    setEditingScheduleId(null)
    setScheduleName(selectedStrategy?.name ? `${selectedStrategy.name} schedule` : 'Optimizer schedule')
    setScheduleEnabled(true)
    setScheduleTimezone(Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC')
    setScheduleCadenceKind('interval')
    setScheduleIntervalMinutes(240)
    setScheduleTimeOfDay('09:00')
    setScheduleWeekdays([1, 2, 3, 4, 5])
    setScheduleLookbackAmount(DEFAULT_SCHEDULE_LOOKBACK_AMOUNT)
    setScheduleLookbackUnit(DEFAULT_SCHEDULE_LOOKBACK_UNIT)
  }, [selectedStrategy])

  const applyScheduleDraft = useCallback((schedule: OptimizerSchedule) => {
    setOptimizerMode('schedule')
    setEditingScheduleId(schedule.id)
    setScheduleName(schedule.name)
    setScheduleEnabled(schedule.enabled)
    setScheduleTimezone(schedule.timezone || 'UTC')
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
    selectedStrategyId,
    setSelectedStrategyId,
    isRunModalOpen,
    setIsRunModalOpen,
    selectedStrategy,
    toggleDraftSymbol,
    handleConfirmSymbols,
    handleSelectAllSymbols,
    handleClearSymbols,
    toggleTimeframe,
    applyRunDraft,
    resetScheduleDraft,
    applyScheduleDraft,
    toggleScheduleWeekday,
    strategyMenuOpen,
    setStrategyMenuOpen,
    strategyMenuStyle,
    strategyMenuRef,
    strategyMenuTriggerRef,
    strategyMenuPopoverRef,
    modeMenuOpen,
    setModeMenuOpen,
    modeMenuStyle,
    modeMenuRef,
    modeMenuTriggerRef,
    modeMenuPopoverRef,
    sortMenuOpen,
    setSortMenuOpen,
    sortMenuStyle,
    sortMenuRef,
    sortMenuTriggerRef,
    sortMenuPopoverRef,
  }
}
