import { useCallback, useEffect, useRef, useState } from 'react'
import { useI18n } from '../../i18n'
import type {
  OptimizerAdaptiveQualityPolicy,
  OptimizerExecutionMode,
  OptimizerRelativeRangeUnit,
  OptimizerSchedule,
} from '../../lib/api'
import { api } from '../../lib/api'
import { loadScript } from '../../lib/scriptCatalog'
import type { OptimizerRunUpdate } from '../../store/appEventsStore'
import {
  buildOptimizerScheduleCadence,
  buildOptimizerScheduleRequest,
  validateOptimizerScheduleDraft,
} from './gridOptimizerScheduleModel'
import type {
  OptimizerPreparedOverrides,
  ScheduleCadenceKind,
} from './types'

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
  preparedOptimizerOverrides: OptimizerPreparedOverrides
  scheduleName: string
  scheduleEnabled: boolean
  scheduleTimezone: string
  scheduleCadenceKind: ScheduleCadenceKind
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
  const { t } = useI18n()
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
      setScheduleError(err instanceof Error ? err.message : 'Failed to load scan plans')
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

  const buildCadence = useCallback(
    () =>
      buildOptimizerScheduleCadence({
        scheduleCadenceKind,
        scheduleIntervalMinutes,
        scheduleTimeOfDay,
        scheduleWeekdays,
      }),
    [scheduleCadenceKind, scheduleIntervalMinutes, scheduleTimeOfDay, scheduleWeekdays],
  )

  const buildRequest = useCallback(async () => {
    const validationError = validateOptimizerScheduleDraft({
      preparedOptimizerOverrides,
      selectedScript,
      selectedSymbols,
      selectedTimeframes,
      t,
    })
    if (validationError) {
      setScheduleError(validationError)
      return null
    }
    if (!selectedScript) return null

    const script = await loadScript(selectedScript.id)
    return buildOptimizerScheduleRequest({
      adaptiveQuality,
      code: script.code,
      execMode,
      preparedOptimizerOverrides,
      scheduleLookbackAmount,
      scheduleLookbackUnit,
      selectedScript,
      selectedSymbols,
      selectedTimeframes,
      sortBy,
      topK,
    })
  }, [
    adaptiveQuality,
    execMode,
    preparedOptimizerOverrides,
    scheduleLookbackAmount,
    scheduleLookbackUnit,
    selectedScript,
    selectedSymbols,
    selectedTimeframes,
    sortBy,
    topK,
    t,
  ])

  const handleSaveSchedule = useCallback(async () => {
    const request = await buildRequest()
    if (!request || !selectedScript) return
    const trimmedName = scheduleName.trim()
    if (!trimmedName) {
      setScheduleError(t('scan.schedule.error.emptyName'))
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
      const message = err instanceof Error ? err.message : 'Failed to save scan plan'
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
    t,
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
      const message = err instanceof Error ? err.message : 'Failed to delete scan plan'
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
      const message = err instanceof Error ? err.message : 'Failed to start scheduled scan run'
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
      const message = err instanceof Error ? err.message : 'Failed to update scan plan'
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
