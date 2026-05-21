export const formatStrategyTradeQuantity = (quantity?: number | null): string | null => {
  if (!Number.isFinite(quantity)) return null
  const absoluteQuantity = Math.abs(quantity!)
  if (absoluteQuantity === 0) return '0'
  if (absoluteQuantity >= 1_000_000) {
    return absoluteQuantity.toPrecision(7).replace(/0+$/, '').replace(/\.$/, '')
  }
  const fixed = absoluteQuantity.toFixed(8).replace(/0+$/, '').replace(/\.$/, '')
  if (fixed !== '0') return fixed
  return absoluteQuantity.toExponential(2)
}
