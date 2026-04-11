import { normalizeTimeframe } from '../lib/timeframe'
import { readUserSettings } from '../lib/userSettings'
export const DEFAULT_CODE = `// Pine Script Strategy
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

const savedSettings = readUserSettings()
export const DEFAULT_LAST_OPENED_STRATEGY_ID = savedSettings.lastOpenedStrategyId ?? null
export const DEFAULT_SYMBOL =
  typeof savedSettings.symbol === 'string' && savedSettings.symbol.trim().length > 0
    ? savedSettings.symbol.trim()
    : 'SOLUSDT'
export const DEFAULT_TIMEFRAME =
  typeof savedSettings.timeframe === 'string' && savedSettings.timeframe.trim().length > 0
    ? normalizeTimeframe(savedSettings.timeframe)
    : '5m'
export const DEFAULT_AUTO_RECALCULATE_INPUTS =
  typeof savedSettings.autoRecalculateInputs === 'boolean'
    ? savedSettings.autoRecalculateInputs
    : true
