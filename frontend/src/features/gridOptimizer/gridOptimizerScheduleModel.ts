import type {
  GridOptimizeRequest,
  OptimizerAdaptiveQualityPolicy,
  OptimizerExecutionMode,
  OptimizerRelativeRangeUnit,
  OptimizerScheduleCadence,
} from '../../lib/api'
import type {
  OptimizerPreparedOverrides,
  ScheduleCadenceKind,
} from './types'

type ScriptSelection = {
  id: string
  name: string
}

export const parseScheduleTimeOfDay = (value: string) => {
  const [hourRaw = '0', minuteRaw = '0'] = value.split(':')
  const hour = Number.parseInt(hourRaw, 10)
  const minute = Number.parseInt(minuteRaw, 10)
  return {
    hour: Number.isFinite(hour) ? Math.min(23, Math.max(0, hour)) : 0,
    minute: Number.isFinite(minute) ? Math.min(59, Math.max(0, minute)) : 0,
  }
}

export const buildOptimizerScheduleCadence = ({
  scheduleCadenceKind,
  scheduleIntervalMinutes,
  scheduleTimeOfDay,
  scheduleWeekdays,
}: {
  scheduleCadenceKind: ScheduleCadenceKind
  scheduleIntervalMinutes: number
  scheduleTimeOfDay: string
  scheduleWeekdays: number[]
}): OptimizerScheduleCadence => {
  if (scheduleCadenceKind === 'interval') {
    return { type: 'interval', every_minutes: Math.max(5, Math.trunc(scheduleIntervalMinutes)) }
  }
  const { hour, minute } = parseScheduleTimeOfDay(scheduleTimeOfDay)
  if (scheduleCadenceKind === 'daily') {
    return { type: 'daily', hour, minute }
  }
  return {
    type: 'weekly',
    hour,
    minute,
    weekdays: scheduleWeekdays.length > 0 ? scheduleWeekdays : [1, 2, 3, 4, 5],
  }
}

export const validateOptimizerScheduleDraft = ({
  preparedOptimizerOverrides,
  selectedScript,
  selectedSymbols,
  selectedTimeframes,
}: {
  preparedOptimizerOverrides: OptimizerPreparedOverrides
  selectedScript: ScriptSelection | null
  selectedSymbols: string[]
  selectedTimeframes: string[]
}) => {
  if (!selectedScript) {
    return 'Select a saved script before saving a scan plan'
  }
  if (selectedSymbols.length === 0 || selectedTimeframes.length === 0) {
    return 'Select at least one symbol and timeframe'
  }
  if (preparedOptimizerOverrides.invalidReasons.length > 0) {
    return preparedOptimizerOverrides.invalidReasons.join(' ')
  }
  if (preparedOptimizerOverrides.enabled.length === 0) {
    return 'Enable at least one parameter to scan'
  }
  return null
}

export const buildOptimizerScheduleRequest = ({
  adaptiveQuality,
  code,
  execMode,
  preparedOptimizerOverrides,
  scheduleLookbackAmount,
  scheduleLookbackUnit,
  selectedScript,
  selectedSymbols,
  selectedTimeframes,
  sortBy,
  topK,
}: {
  adaptiveQuality: OptimizerAdaptiveQualityPolicy
  code: string
  execMode: OptimizerExecutionMode
  preparedOptimizerOverrides: OptimizerPreparedOverrides
  scheduleLookbackAmount: number
  scheduleLookbackUnit: OptimizerRelativeRangeUnit
  selectedScript: ScriptSelection
  selectedSymbols: string[]
  selectedTimeframes: string[]
  sortBy: string
  topK: number
}): GridOptimizeRequest => {
  const lookbackAmount = Math.max(1, Math.trunc(scheduleLookbackAmount))
  const request: GridOptimizeRequest = {
    script_id: selectedScript.id,
    code,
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
}
