import { useCallback, useEffect, useRef, useState } from 'react'
import type {
  GridOptimizeRequest,
  OptimizerAdaptiveQualityPolicy,
  OptimizerExecutionMode,
  OptimizerRelativeRangeUnit,
  OptimizerSchedule,
  OptimizerScheduleCadence,
  ParamRangeOverride,
} from '../../lib/api'
import { api } from '../../lib/api'
import { loadScript } from '../../lib/scriptCatalog'
import type { OptimizerRunUpdate } from '../../store/appEventsStore'

const parseTimeOfDay = (value: string) => {
  const [hourRaw = '0', minuteRaw = '0'] = value.split(':')
  const hour = Number.parseInt(hourRaw, 10)
  const minute = Number.parseInt(minuteRaw, 10)
  return {
    hour: Number.isFinite(hour) ? Math.min(23, Math.max(0, hour)) : 0,
    minute: Number.isFinite(minute) ? Math.min(59, Math.max(0, minute)) : 0,
  }
}

export default function useGridOptimizerSchedules({
  selectedScript,
  selectedSymbols,
  selectedTimeframes,
  execMode,
  adaptiveQuality,
  topK,
  sortBy,
  preparedOptimizerOverrides,
  scheduleName,
  scheduleEnabled,
  scheduleTimezone,
  scheduleCadenceKind,
  scheduleIntervalMinutes,
  scheduleTimeOfDay,
  scheduleWeekdays,
  scheduleLookbackAmount,
  scheduleLookbackUnit,
  editingScheduleId,
  setEditingScheduleId,
  setError,
  lastOptimizerUpdate,
}: {
  selectedScript: { id: string; name: string } | null
  selectedSymbols: string[]
  selectedTimeframes: string[]
  execMode: OptimizerExecutionMode
  adaptiveQuality: OptimizerAdaptiveQualityPolicy
  topK: number
  sortBy: string
  preparedOptimizerOverrides: {
    overrides: Record<string, ParamRangeOverride>
    enabled: Array<{ id: string; label: string; count: number }>
    invalidReasons: string[]
  }
  scheduleName: string
  scheduleEnabled: boolean
  scheduleTimezone: string
  scheduleCadenceKind: 'interval' | 'daily' | 'weekly'
  scheduleIntervalMinutes: number
  scheduleTimeOfDay: string
  scheduleWeekdays: number[]
  scheduleLookbackAmount: number
  scheduleLookbackUnit: OptimizerRelativeRangeUnit
  editingScheduleId: string | null
  setEditingScheduleId: (value: string | null) => void
  setError: (value: string | null) => void
  lastOptimizerUpdate: OptimizerRunUpdate | null
}) {
  const [schedules, setSchedules] = useState<OptimizerSchedule[]>([])
  const [isLoadingSchedules, setIsLoadingSchedules] = useState(false)
  const [isSavingSchedule, setIsSavingSchedule] = useState(false)
  const [isDeletingSchedule, setIsDeletingSchedule] = useState(false)
  const [runningScheduleId, setRunningScheduleId] = useState<string | null>(null)
  const [scheduleError, setScheduleError] = useState<string | null>(null)
  const lastScheduleRefreshKeyRef = useRef<string | null>(null)

  const loadSchedules = useCallback(async () => {
    setIsLoadingSchedules(true)
    try {
      const response = await api.optimizerListSchedules()
      setSchedules(response.schedules)
    } catch (err) {
      setScheduleError(err instanceof Error ? err.message : 'Failed to load optimizer schedules')
    } finally {
      setIsLoadingSchedules(false)
    }
  }, [])

  useEffect(() => {
    void loadSchedules()
  }, [loadSchedules])

  useEffect(() => {
    if (
      !lastOptimizerUpdate ||
      lastOptimizerUpdate.trigger_source !== 'scheduled' ||
      !lastOptimizerUpdate.schedule_id
    ) {
      return
    }

    if (
      lastOptimizerUpdate.status !== 'queued' &&
      lastOptimizerUpdate.status !== 'completed' &&
      lastOptimizerUpdate.status !== 'failed' &&
      lastOptimizerUpdate.status !== 'canceled'
    ) {
      return
    }

    const refreshKey = `${lastOptimizerUpdate.run_id}:${lastOptimizerUpdate.status}`
    if (lastScheduleRefreshKeyRef.current === refreshKey) return
    lastScheduleRefreshKeyRef.current = refreshKey
    void loadSchedules()
  }, [lastOptimizerUpdate, loadSchedules])

  const buildCadence = useCallback((): OptimizerScheduleCadence => {
    if (scheduleCadenceKind === 'interval') {
      return { type: 'interval', every_minutes: Math.max(5, Math.trunc(scheduleIntervalMinutes)) }
    }
    const { hour, minute } = parseTimeOfDay(scheduleTimeOfDay)
    if (scheduleCadenceKind === 'daily') {
      return { type: 'daily', hour, minute }
    }
    return {
      type: 'weekly',
      hour,
      minute,
      weekdays: scheduleWeekdays.length > 0 ? scheduleWeekdays : [1, 2, 3, 4, 5],
    }
  }, [scheduleCadenceKind, scheduleIntervalMinutes, scheduleTimeOfDay, scheduleWeekdays])

  const buildRequest = useCallback(async (): Promise<GridOptimizeRequest | null> => {
    if (!selectedScript) {
      setScheduleError('Select a saved script before saving a schedule')
      return null
    }
    if (selectedSymbols.length === 0 || selectedTimeframes.length === 0) {
      setScheduleError('Select at least one symbol and timeframe')
      return null
    }
    if (preparedOptimizerOverrides.invalidReasons.length > 0) {
      setScheduleError(preparedOptimizerOverrides.invalidReasons.join(' '))
      return null
    }
    if (preparedOptimizerOverrides.enabled.length === 0) {
      setScheduleError('Enable at least one parameter to optimize')
      return null
    }

    const lookbackAmount = Math.max(1, Math.trunc(scheduleLookbackAmount))
    const script = await loadScript(selectedScript.id)

    const request: GridOptimizeRequest = {
      script_id: selectedScript.id,
      code: script.code,
      symbols: selectedSymbols,
      timeframes: selectedTimeframes,
      range: undefined,
      lookback: { amount: lookbackAmount, unit: scheduleLookbackUnit },
      param_overrides: preparedOptimizerOverrides.overrides,
      execution_mode: execMode,
      top_k: topK,
      sort_by: sortBy,
    }
    if (execMode === 'cpu_adaptive' && adaptiveQuality !== 'off') {
      request.adaptive_quality = adaptiveQuality
    }
    return request
  }, [
    adaptiveQuality,
    execMode,
    preparedOptimizerOverrides.enabled.length,
    preparedOptimizerOverrides.invalidReasons,
    preparedOptimizerOverrides.overrides,
    scheduleLookbackAmount,
    scheduleLookbackUnit,
    selectedScript,
    selectedSymbols,
    selectedTimeframes,
    sortBy,
    topK,
  ])

  const handleSaveSchedule = useCallback(async () => {
    const request = await buildRequest()
    if (!request || !selectedScript) return
    const trimmedName = scheduleName.trim()
    if (!trimmedName) {
      setScheduleError('Schedule name cannot be empty')
      return
    }

    setIsSavingSchedule(true)
    setScheduleError(null)
    setError(null)
    try {
      const payload = {
        script_id: selectedScript.id,
        name: trimmedName,
        enabled: scheduleEnabled,
        timezone: scheduleTimezone,
        cadence: buildCadence(),
        request,
      }
      const saved = editingScheduleId
        ? await api.optimizerUpdateSchedule(editingScheduleId, payload)
        : await api.optimizerCreateSchedule(payload)
      setSchedules((prev) => {
        const filtered = prev.filter((schedule) => schedule.id !== saved.id)
        return [saved, ...filtered].sort((lhs, rhs) => rhs.updated_at - lhs.updated_at)
      })
      setEditingScheduleId(saved.id)
      return saved
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to save optimizer schedule'
      setScheduleError(message)
      setError(message)
      return null
    } finally {
      setIsSavingSchedule(false)
    }
  }, [
    buildCadence,
    buildRequest,
    editingScheduleId,
    scheduleEnabled,
    scheduleName,
    scheduleTimezone,
    selectedScript,
    setEditingScheduleId,
    setError,
  ])

  const handleDeleteSchedule = useCallback(async (schedule: OptimizerSchedule) => {
    setIsDeletingSchedule(true)
    setScheduleError(null)
    try {
      await api.optimizerDeleteSchedule(schedule.id)
      setSchedules((prev) => prev.filter((item) => item.id !== schedule.id))
      if (editingScheduleId === schedule.id) {
        setEditingScheduleId(null)
      }
      return true
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to delete optimizer schedule'
      setScheduleError(message)
      setError(message)
      return false
    } finally {
      setIsDeletingSchedule(false)
    }
  }, [editingScheduleId, setEditingScheduleId, setError])

  const handleRunScheduleNow = useCallback(async (schedule: OptimizerSchedule) => {
    setRunningScheduleId(schedule.id)
    setScheduleError(null)
    try {
      await api.optimizerRunScheduleNow(schedule.id)
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to start scheduled optimizer run'
      setScheduleError(message)
      setError(message)
    } finally {
      setRunningScheduleId(null)
    }
  }, [setError])

  const handleToggleEnabled = useCallback(async (schedule: OptimizerSchedule) => {
    setScheduleError(null)
    try {
      const updated = await api.optimizerUpdateSchedule(schedule.id, {
        script_id: schedule.script_id,
        name: schedule.name,
        enabled: !schedule.enabled,
        timezone: schedule.timezone,
        cadence: schedule.cadence,
        request: schedule.request,
      })
      setSchedules((prev) =>
        prev
          .map((item) => (item.id === updated.id ? updated : item))
          .sort((lhs, rhs) => rhs.updated_at - lhs.updated_at)
      )
      if (editingScheduleId === updated.id) {
        setEditingScheduleId(updated.id)
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to update optimizer schedule'
      setScheduleError(message)
      setError(message)
    }
  }, [editingScheduleId, setEditingScheduleId, setError])

  return {
    schedules,
    isLoadingSchedules,
    isSavingSchedule,
    isDeletingSchedule,
    runningScheduleId,
    scheduleError,
    setScheduleError,
    loadSchedules,
    handleSaveSchedule,
    handleDeleteSchedule,
    handleRunScheduleNow,
    handleToggleEnabled,
  }
}
