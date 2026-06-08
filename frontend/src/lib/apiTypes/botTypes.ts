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
  first_run_started_at?: number | null
  stats?: BotStats | null
}

export interface CreateBotRequest {
  script_id?: string | null
  symbol: string
  timeframe: string
  mode?: string
  config?: Record<string, unknown>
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
  calibration?: BotCalibrationStats | null
}

export interface BotCalibrationStats {
  profiles: BotCalibrationProfile[]
  active_profile?: BotCalibrationProfile | null
  last_observation?: BotCalibrationObservation | null
}

export interface BotCalibrationProfile {
  venue: string
  symbol: string
  timeframe: string
  liquidity_regime: string
  observation_count: number
  fill_count: number
  rejected_order_count: number
  partial_fill_count: number
  cancel_race_count: number
  replace_race_count: number
  ack_latency_count: number
  fill_latency_count: number
  avg_signed_fill_price_bps: number
  avg_abs_fill_price_bps: number
  max_abs_fill_price_bps: number
  avg_ack_latency_ms: number
  max_ack_latency_ms: number
  avg_fill_latency_ms: number
  max_fill_latency_ms: number
  avg_partial_fill_ratio: number
  max_partial_fill_ratio: number
  rejection_rate: number
  cancel_race_rate: number
  replace_race_rate: number
  updated_at: number
}

export interface BotCalibrationObservation {
  kind: string
  key: {
    venue: string
    symbol: string
    timeframe: string
    liquidity_regime: string
  }
  order_id?: string | null
  expected_price?: number | null
  actual_price?: number | null
  price_diff?: number | null
  price_diff_bps?: number | null
  latency_ms?: number | null
  partial_fill_ratio?: number | null
  rejection_reason?: string | null
  timestamp: number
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
