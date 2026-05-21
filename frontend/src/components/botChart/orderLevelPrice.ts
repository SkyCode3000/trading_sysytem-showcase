import { roundToStep } from '../chartCanvas/priceFormat'
import { precisionFromMinMove } from '../chartCanvas/pricePrecision'

export const snapOrderLevelPrice = (price: number, mintick?: number | null) => {
  if (!Number.isFinite(price)) return price
  if (!Number.isFinite(mintick) || !mintick || mintick <= 0) return price

  const snapped = Math.max(mintick, roundToStep(price, mintick))
  const precision = precisionFromMinMove(mintick) ?? 8
  return Number(snapped.toFixed(precision))
}
