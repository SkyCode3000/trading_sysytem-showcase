import type { SeriesPriceFormat } from './priceFormat'

export const optionKey = (...parts: Array<string | number | boolean | null | undefined>) =>
  parts.map((part) => String(part ?? '')).join('|')

export const priceFormatKeyParts = (format: SeriesPriceFormat | null) => [
  format ? 'price' : null,
  format?.precision ?? null,
  format?.minMove ?? null,
] as const
