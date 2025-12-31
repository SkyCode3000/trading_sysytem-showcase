import { create } from 'zustand'
import type { InputSchema } from '../lib/api'

interface BacktestResult {
  runId: string
  runHash: string
  engineUsed?: string
  engineAttempted?: string
  engineFallbackReason?: string
  metrics: {
    netProfit: number
    netProfitPercent: number
    totalTrades: number
    winningTrades: number
    losingTrades: number
    winRate: number
    profitFactor: number
    maxDrawdown: number
    maxDrawdownPercent: number
  } | null
  trades: Trade[]
  equityCurve: number[]
  plots: Record<string, (number | null)[]>
}

interface Trade {
  entryBar: number
  entryTime: number
  entryPrice: number
  exitBar: number
  exitTime: number
  exitPrice: number
  qty: number
  direction: string
  pnl: number
  id: string
}

interface OhlcvBar {
  time: number
  open: number
  high: number
  low: number
  close: number
  volume: number
}

interface SavedStrategy {
  id: string
  name: string
  code: string
  createdAt: number
  updatedAt: number
}

interface AppState {
  // Code
  code: string
  setCode: (code: string) => void
  
  // Symbol/Timeframe
  symbol: string
  setSymbol: (symbol: string) => void
  timeframe: string
  setTimeframe: (timeframe: string) => void
  
  // Data
  bars: OhlcvBar[]
  setBars: (bars: OhlcvBar[]) => void
  
  // Results
  result: BacktestResult | null
  setResult: (result: BacktestResult | null) => void

  // Backtest engine
  backtestEngine: 'cpu' | 'gpu' | 'auto'
  setBacktestEngine: (engine: 'cpu' | 'gpu' | 'auto') => void

  // Inputs schema and values
  inputsSchema: InputSchema[]
  setInputsSchema: (schema: InputSchema[]) => void
  inputValues: Record<string, unknown>
  setInputValue: (id: string, value: unknown) => void
  setInputValues: (values: Record<string, unknown>) => void
  
  // Loading state
  isLoading: boolean
  setIsLoading: (loading: boolean) => void
  
  // Error
  error: string | null
  setError: (error: string | null) => void

  // Engine notice
  engineNotice: string | null
  setEngineNotice: (notice: string | null) => void
  
  // Compiled IR
  irId: string | null
  setIrId: (id: string | null) => void
  
  // Current strategy
  currentStrategy: SavedStrategy | null
  setCurrentStrategy: (strategy: SavedStrategy | null) => void
  
  // Strategies list
  strategies: SavedStrategy[]
  setStrategies: (strategies: SavedStrategy[]) => void
}

const DEFAULT_CODE = `// Pine Script Strategy
//@version=5
strategy("SMA Crossover", overlay=true)

// Inputs
fast_length = input.int(10, "Fast SMA")
slow_length = input.int(20, "Slow SMA")

// Calculate SMAs
fast_sma = ta.sma(close, fast_length)
slow_sma = ta.sma(close, slow_length)

// Plot
plot(fast_sma, color=color.blue, title="Fast SMA")
plot(slow_sma, color=color.red, title="Slow SMA")

// Strategy logic
if ta.crossover(fast_sma, slow_sma)
    strategy.entry("Long", strategy.long)

if ta.crossunder(fast_sma, slow_sma)
    strategy.close("Long")
`

export const useAppStore = create<AppState>((set) => ({
  code: DEFAULT_CODE,
  setCode: (code) => set({ code }),
  
  symbol: 'BTCUSDT',
  setSymbol: (symbol) => set({ symbol }),
  
  timeframe: '1h',
  setTimeframe: (timeframe) => set({ timeframe }),
  
  bars: [],
  setBars: (bars) => set({ bars }),
  
  result: null,
  setResult: (result) => set({ result }),

  backtestEngine: 'cpu',
  setBacktestEngine: (backtestEngine) => set({ backtestEngine }),

  inputsSchema: [],
  setInputsSchema: (inputsSchema) => set({ inputsSchema }),
  inputValues: {},
  setInputValue: (id, value) => set((state) => ({
    inputValues: { ...state.inputValues, [id]: value },
  })),
  setInputValues: (values) => set({ inputValues: values }),
  
  isLoading: false,
  setIsLoading: (isLoading) => set({ isLoading }),
  
  error: null,
  setError: (error) => set({ error }),

  engineNotice: null,
  setEngineNotice: (engineNotice) => set({ engineNotice }),
  
  irId: null,
  setIrId: (irId) => set({ irId }),
  
  currentStrategy: null,
  setCurrentStrategy: (currentStrategy) => set({ currentStrategy }),
  
  strategies: [],
  setStrategies: (strategies) => set({ strategies }),
}))
