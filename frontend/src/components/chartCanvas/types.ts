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

export type BotChartTradeMarker = {
  id: string
  time: number
  price: number
  side: 'buy' | 'sell' | 'unknown'
  qty?: number | null
  label?: string
}

export type BotChartOrderLevel = {
  id: string
  orderId: string
  valueKind: 'price' | 'stop_price'
  price: number
  side: 'buy' | 'sell' | 'unknown'
  orderType: string
  status: string
  role: 'entry' | 'stop_loss' | 'take_profit' | 'stop' | 'limit' | 'target'
  label: string
  editable?: boolean
  pending?: boolean
  modifyState?: 'pending' | 'accepted' | 'rejected'
}
