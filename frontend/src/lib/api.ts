import axios from 'axios'

const client = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'http://localhost:3001',
  timeout: 60000,
})

export interface CompileResponse {
  ir_id: string
  inputs_schema: InputSchema[]
  diagnostics: Diagnostic[]
  engine_version: string
  engine_semantics_version: string
}

export interface InputSchema {
  id: string
  type: string
  default: unknown
  min?: number
  max?: number
  step?: number
  options?: string[]
}

export interface Diagnostic {
  severity: string
  message: string
  line: number
  col: number
}

export interface BacktestResponse {
  run_id: string
  run_hash: string
  engine_version: string
  engine_semantics_version: string
  pine_version: string
  ir_version: string
  builtins_version: string
  engine_used?: string
  engine_attempted?: string
  engine_fallback_reason?: string
  metrics: MetricsResponse | null
  trades: TradeResponse[]
  equity_curve: number[]
  plots: Record<string, (number | null)[]>
}

export interface EngineCompatResponse {
  supported: boolean
  engine: string
  reason?: string
}

export interface MetricsResponse {
  net_profit: number
  net_profit_percent: number
  gross_profit: number
  gross_loss: number
  total_trades: number
  winning_trades: number
  losing_trades: number
  win_rate: number
  profit_factor: number
  max_drawdown: number
  max_drawdown_percent: number
}

export interface TradeResponse {
  entry_bar: number
  entry_time: number
  entry_price: number
  exit_bar: number
  exit_time: number
  exit_price: number
  qty: number
  direction: string
  pnl: number
  id: string
}

export interface DataResponse {
  symbol: string
  timeframe: string
  bars: BarData[]
}

export interface BarData {
  time: number
  open: number
  high: number
  low: number
  close: number
  volume: number
}

export interface StrategyResponse {
  id: string
  name: string
  code: string
  created_at: number
  updated_at: number
}

export const api = {
  async compile(code: string, pineVersion = 'v5'): Promise<CompileResponse> {
    const res = await client.post<CompileResponse>('/v1/compile', {
      code,
      pine_version: pineVersion,
    })
    return res.data
  },

  async backtest(
    irId: string,
    symbol: string,
    timeframe: string,
    range?: { from: number; to: number },
    inputs?: Record<string, unknown>,
    engine?: 'cpu' | 'gpu' | 'auto'
  ): Promise<BacktestResponse> {
    const res = await client.post<BacktestResponse>('/v1/backtest', {
      ir_id: irId,
      symbol,
      timeframe,
      range,
      inputs,
      engine,
    })
    return res.data
  },

  async engineCompat(irId: string, engine: 'cpu' | 'gpu' | 'auto'): Promise<EngineCompatResponse> {
    const res = await client.post<EngineCompatResponse>('/v1/engine/compat', {
      ir_id: irId,
      engine,
    })
    return res.data
  },

  async getData(
    symbol: string,
    timeframe: string,
    startTime?: number,
    endTime?: number,
    limit = 1000
  ): Promise<DataResponse> {
    const params = new URLSearchParams()
    if (startTime) params.set('startTime', startTime.toString())
    if (endTime) params.set('endTime', endTime.toString())
    params.set('limit', limit.toString())

    const res = await client.get<DataResponse>(
      `/v1/data/${symbol}/${timeframe}?${params.toString()}`
    )
    return res.data
  },

  // Strategy CRUD
  async listStrategies(): Promise<StrategyResponse[]> {
    const res = await client.get<StrategyResponse[]>('/v1/strategies')
    return res.data
  },

  async getStrategy(id: string): Promise<StrategyResponse> {
    const res = await client.get<StrategyResponse>(`/v1/strategies/${id}`)
    return res.data
  },

  async saveStrategy(name: string, code: string, id?: string): Promise<StrategyResponse> {
    const res = await client.post<StrategyResponse>('/v1/strategies', { id, name, code })
    return res.data
  },

  async deleteStrategy(id: string): Promise<void> {
    await client.delete(`/v1/strategies/${id}`)
  },

  // Grid Optimization
  async gridOptimize(request: GridOptimizeRequest): Promise<GridOptimizeResponse> {
    const res = await client.post<GridOptimizeResponse>('/v1/gpu/optimize', request)
    return res.data
  },

  async extractInputs(code: string): Promise<ExtractInputsResponse> {
    const res = await client.post<ExtractInputsResponse>('/v1/extract-inputs', { code })
    return res.data
  },
}

export interface ExtractInputsResponse {
  inputs: InputSchemaItem[]
  is_strategy: boolean
}

export interface GridOptimizeRequest {
  code: string
  symbols: string[]
  timeframes: string[]
  param_overrides?: Record<string, ParamRangeOverride>
  top_k?: number
  sort_by?: string
  execution_mode?: 'cpu' | 'hybrid' | 'gpu'
}

export type ParamRangeOverride = 
  | { min: number; max: number; step: number }
  | { options: unknown[] }

export interface GridOptimizeResponse {
  total_configs: number
  execution_time_ms: number
  input_schema: InputSchemaItem[]
  results: GridResult[]
}

export interface InputSchemaItem {
  id: string
  title: string
  param_type: string
  default_value: unknown
  min?: number
  max?: number
  step?: number
  options?: string[]
}

export interface GridResult {
  symbol: string
  timeframe: string
  inputs: Record<string, unknown>
  net_profit: number
  total_return_pct: number
  num_trades: number
  win_rate: number
  max_drawdown_pct: number
  sharpe_ratio: number
  profit_factor: number
}
