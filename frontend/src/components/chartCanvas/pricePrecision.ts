export const SAMPLE_LIMIT = 300
export const MAX_DECIMALS = 8

export const normalizePrecision = (precision: number) => {
  if (!Number.isFinite(precision)) return 0
  const rounded = Math.round(precision)
  if (rounded < 0) return 0
  return Math.min(rounded, 10)
}

export const precisionFromPricescale = (pricescale: number) => {
  if (!Number.isFinite(pricescale) || pricescale <= 0) return null
  const log10 = Math.log10(pricescale)
  if (!Number.isFinite(log10)) return null
  const rounded = Math.round(log10)
  const pow = Math.pow(10, rounded)
  if (!Number.isFinite(pow) || Math.abs(pow - pricescale) > 1e-6) return null
  return normalizePrecision(rounded)
}

export const precisionFromMinMove = (minMove: number) => {
  if (!Number.isFinite(minMove) || minMove <= 0) return null
  const fixed = minMove.toFixed(12)
  const trimmed = trimTrailingZeros(fixed)
  const dot = trimmed.indexOf('.')
  if (dot === -1) return 0
  return normalizePrecision(trimmed.length - dot - 1)
}

export const decimalsFromValue = (value: number) => {
  if (!Number.isFinite(value)) return 0
  const fixed = value.toFixed(MAX_DECIMALS)
  const trimmed = trimTrailingZeros(fixed)
  const dot = trimmed.indexOf('.')
  if (dot === -1) return 0
  return trimmed.length - dot - 1
}

export const trimTrailingZeros = (value: string) => value.replace(/0+$/, '').replace(/\.$/, '')
