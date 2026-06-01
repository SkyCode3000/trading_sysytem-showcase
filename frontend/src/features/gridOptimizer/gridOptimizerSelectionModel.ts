import type {
  GridOptimizeRequest,
  OptimizerExecutionMode,
  OptimizerRelativeRangeUnit,
} from '../../lib/api'

export type ScriptOption = {
  id: string
  name: string
  kind?: string | null
}

export type OptimizerMode = 'manual' | 'schedule'
export type ScheduleCadenceKind = 'interval' | 'daily' | 'weekly'

export const DEFAULT_SCHEDULE_LOOKBACK_AMOUNT = 1
export const DEFAULT_SCHEDULE_LOOKBACK_UNIT: OptimizerRelativeRangeUnit = 'day'

const HOUR_MS = 60 * 60 * 1000
const DAY_MS = 24 * HOUR_MS

export const normalizeOptimizerExecutionMode = (
  value: string | undefined | null,
): OptimizerExecutionMode => {
  if (
    value === 'cpu' ||
    value === 'cpu_adaptive' ||
    value === 'gpu_fast' ||
    value === 'gpu_full_parity'
  ) {
    return value
  }
  return 'gpu_fast'
}

export const inferScheduleLookbackFromRequest = (
  request?: GridOptimizeRequest | null,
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
