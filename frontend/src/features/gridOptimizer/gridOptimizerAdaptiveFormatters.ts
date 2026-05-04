export const formatAdaptiveValue = (value: unknown) => {
  if (typeof value === 'number') {
    return Number.isInteger(value) ? String(value) : value.toFixed(4).replace(/\.?0+$/, '')
  }
  if (typeof value === 'boolean') return value ? 'True' : 'False'
  if (typeof value === 'string') return value
  if (value == null) return '--'
  return String(value)
}

export const formatAdaptiveMetricNumber = (value: number) => {
  if (!Number.isFinite(value)) return '--'
  const abs = Math.abs(value)
  if (Number.isInteger(value) && abs < 10000) return String(value)
  if (abs >= 1000000) return value.toExponential(2)
  if (abs >= 1000) return value.toFixed(0)
  if (abs >= 100) return value.toFixed(1)
  if (abs >= 10) return value.toFixed(2)
  return value.toFixed(4).replace(/\.?0+$/, '')
}

export const formatAdaptiveQualityLabel = (value: string) =>
  value
    .split('_')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ')

export const formatAdaptiveRatio = (value?: number | null) =>
  typeof value === 'number' && Number.isFinite(value) ? value.toFixed(3) : '--'

export const formatAdaptiveScorePct = (value?: number | null) =>
  typeof value === 'number' && Number.isFinite(value) ? `${(value * 100).toFixed(0)}%` : '--'
