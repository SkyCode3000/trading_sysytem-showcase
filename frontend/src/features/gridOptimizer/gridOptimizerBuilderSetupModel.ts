import type { OptimizerRelativeRangeUnit } from '../../lib/api'

export type RangePresetId = '1w' | '1m' | '3m' | '1y' | 'all'
export type ScheduleLookbackPresetId =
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

export const RANGE_PRESETS: Array<{ id: RangePresetId; label: string }> = [
  { id: '1w', label: '1W' },
  { id: '1m', label: '1M' },
  { id: '3m', label: '3M' },
  { id: '1y', label: '1Y' },
  { id: 'all', label: 'All' },
]

export const SCHEDULE_WEEKDAYS = [
  { value: 1, label: 'Mon' },
  { value: 2, label: 'Tue' },
  { value: 3, label: 'Wed' },
  { value: 4, label: 'Thu' },
  { value: 5, label: 'Fri' },
  { value: 6, label: 'Sat' },
  { value: 7, label: 'Sun' },
]

export const SCHEDULE_LOOKBACK_PRESETS: Array<{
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

export const LOOKBACK_UNIT_OPTIONS: Array<{ value: OptimizerRelativeRangeUnit; label: string }> = [
  { value: 'hour', label: 'Hours' },
  { value: 'day', label: 'Days' },
  { value: 'week', label: 'Weeks' },
  { value: 'month', label: 'Months' },
]

export const formatListPreview = (items: string[], maxVisible: number) => {
  if (items.length === 0) return []
  if (items.length <= maxVisible) return items
  return [...items.slice(0, maxVisible), `+${items.length - maxVisible}`]
}
