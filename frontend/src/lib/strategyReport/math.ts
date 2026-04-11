export const DAY_MS = 24 * 60 * 60 * 1000
export const EPSILON = 1e-9

export const sum = (values: number[]) => values.reduce((total, value) => total + value, 0)

export const mean = (values: number[]) => (values.length ? sum(values) / values.length : null)

export const standardDeviation = (values: number[]) => {
  if (values.length < 2) return null
  const avg = mean(values)
  if (avg === null) return null
  const variance = values.reduce((total, value) => total + (value - avg) ** 2, 0) / values.length
  return variance > 0 ? Math.sqrt(variance) : 0
}

export const normalizeTimeMs = (value?: number | null) => {
  if (!Number.isFinite(value) || (value ?? 0) <= 0) return null
  const next = Number(value)
  return next < 1_000_000_000_000 ? next * 1000 : next
}

export const safeRatio = (numerator: number, denominator: number) =>
  Math.abs(denominator) <= EPSILON ? null : numerator / denominator

export const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value))
