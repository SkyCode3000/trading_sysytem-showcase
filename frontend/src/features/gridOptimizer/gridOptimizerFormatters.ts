type CountFormatOptions = {
  fallback?: string
  rounding?: 'floor' | 'round'
}

export const formatGridOptimizerCount = (
  value: number,
  { fallback = 'many', rounding = 'round' }: CountFormatOptions = {},
) => {
  if (!Number.isFinite(value)) return fallback
  const rounded = rounding === 'floor' ? Math.floor(value) : Math.round(value)
  return new Intl.NumberFormat('en-US').format(Math.max(0, rounded))
}

export const formatGridOptimizerScopeList = (items: string[], limit = 3) => {
  if (items.length <= limit) return items.join(', ')
  return `${items.slice(0, limit).join(', ')} +${items.length - limit}`
}
