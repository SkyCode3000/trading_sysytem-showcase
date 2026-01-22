import type { Syminfo } from './api'

const mergeValue = <T>(primary?: T | null, fallback?: T | null): T | null =>
  primary ?? fallback ?? null

const isValidTick = (value?: number | null): value is number =>
  value !== undefined && value !== null && Number.isFinite(value) && value > 0

const pickMintick = (primary?: number | null, fallback?: number | null): number | null => {
  if (isValidTick(primary)) return primary
  if (isValidTick(fallback)) return fallback
  return mergeValue(primary ?? null, fallback ?? null)
}

const pairToMinMove = (minmove?: number | null, pricescale?: number | null) => {
  if (!Number.isFinite(minmove) || !Number.isFinite(pricescale)) return null
  if (!minmove || !pricescale || minmove <= 0 || pricescale <= 0) return null
  return minmove / pricescale
}

export const mergeSyminfo = (
  primary?: Syminfo | null,
  fallback?: Syminfo | null
): Syminfo | null => {
  if (!primary && !fallback) return null
  const primaryPairComplete =
    primary?.minmove !== null &&
    primary?.minmove !== undefined &&
    primary?.pricescale !== null &&
    primary?.pricescale !== undefined
  const fallbackPairComplete =
    fallback?.minmove !== null &&
    fallback?.minmove !== undefined &&
    fallback?.pricescale !== null &&
    fallback?.pricescale !== undefined
  const primaryMinMove = pairToMinMove(primary?.minmove ?? null, primary?.pricescale ?? null)
  const fallbackMinMove = pairToMinMove(fallback?.minmove ?? null, fallback?.pricescale ?? null)
  const usePrimaryPair =
    primaryPairComplete && fallbackPairComplete
      ? (primaryMinMove ?? Infinity) <= (fallbackMinMove ?? Infinity)
      : primaryPairComplete
  const useFallbackPair = !usePrimaryPair && fallbackPairComplete

  const primaryMintick = pickMintick(
    primary?.mintick ?? null,
    pairToMinMove(primary?.minmove ?? null, primary?.pricescale ?? null)
  )
  const fallbackMintick = pickMintick(
    fallback?.mintick ?? null,
    pairToMinMove(fallback?.minmove ?? null, fallback?.pricescale ?? null)
  )

  return {
    mintick: pickMintick(primaryMintick, fallbackMintick),
    minmove: usePrimaryPair
      ? primary?.minmove ?? null
      : useFallbackPair
        ? fallback?.minmove ?? null
        : mergeValue(primary?.minmove, fallback?.minmove),
    pricescale: usePrimaryPair
      ? primary?.pricescale ?? null
      : useFallbackPair
        ? fallback?.pricescale ?? null
        : mergeValue(primary?.pricescale, fallback?.pricescale),
    timezone: mergeValue(primary?.timezone, fallback?.timezone),
    session: mergeValue(primary?.session, fallback?.session),
    ticker: mergeValue(primary?.ticker, fallback?.ticker),
    tickerid: mergeValue(primary?.tickerid, fallback?.tickerid),
    prefix: mergeValue(primary?.prefix, fallback?.prefix),
    currency: mergeValue(primary?.currency, fallback?.currency),
    basecurrency: mergeValue(primary?.basecurrency, fallback?.basecurrency),
    description: mergeValue(primary?.description, fallback?.description),
    symbol_type: mergeValue(primary?.symbol_type, fallback?.symbol_type),
    volumetype: mergeValue(primary?.volumetype, fallback?.volumetype),
  }
}
