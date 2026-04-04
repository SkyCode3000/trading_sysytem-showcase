export type HistoryRequest = {
  earliestTime: number
  range: { from: number; to: number }
}

export type HistoryLoadResult =
  | { kind: 'loaded'; added: number }
  | { kind: 'exhausted' }
  | { kind: 'rejected' }

export type ChartViewRange = {
  from: number
  to: number
  barSpacing?: number
  rightOffset?: number
  leftOffset?: number
  fromIndex?: number
  toIndex?: number
  priceRange?: { min: number; max: number }
  autoScale?: boolean
}

export type ChartPriceRanges = {
  main?: { min: number; max: number }
  indicator?: { min: number; max: number }
}
