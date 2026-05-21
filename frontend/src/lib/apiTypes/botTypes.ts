export interface BotResponse {
  id: string
  script_id?: string | null
  status: string
  symbol: string
  timeframe: string
  mode: string
  config: Record<string, unknown>
  created_at: number
  updated_at: number
  latest_run_started_at?: number | null
  stats?: BotStats | null
}

export interface BotStats {
  realized_pnl: number
  unrealized_pnl: number
  net_pnl: number
  position_qty: number
  position_avg_price: number
  fees_paid: number
  orders: number
  trades: number
  last_price?: number | null
  last_update?: number | null
}

export interface BotOrderRecord {
  id: string
  order_id?: string | null
  side: string
  order_type: string
  qty: number
  price?: number | null
  stop_price?: number | null
  status: string
  rejection_reason?: string | null
  filled_qty: number
  avg_fill_price?: number | null
  created_at: number
}

export interface BotFillRecord {
  id: string
  order_id?: string | null
  price: number
  qty: number
  fee: number
  timestamp: number
}

export interface BotLogRecord {
  id: string
  run_id?: string | null
  level: string
  message: string
  context: Record<string, unknown>
  created_at: number
}

export interface BotPositionActionResponse {
  order: BotOrderRecord
  fills: BotFillRecord[]
}
