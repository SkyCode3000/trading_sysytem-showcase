import type { OptimizerExecutionMode } from '../../lib/api'

export const DEFAULT_SYMBOLS = ['BTCUSDT', 'ETHUSDT', 'BNBUSDT', 'SOLUSDT']
export const DEFAULT_TIMEFRAMES = ['1m', '5m', '15m', '1h', '4h', '1d']
export const SORT_OPTIONS = [
  { value: 'total_return', label: 'Return %' },
  { value: 'sharpe', label: 'Sharpe Ratio' },
  { value: 'profit_factor', label: 'Profit Factor' },
  { value: 'win_rate', label: 'Win Rate' },
  { value: 'min_drawdown', label: 'Min Drawdown' },
]

export const BASE_EXEC_MODES = [
  {
    value: 'gpu_fast' as const satisfies OptimizerExecutionMode,
    label: 'GPU Fast',
    description: 'Lightweight GPU screening engine for maximum throughput',
    disabled: false,
  }, {
    value: 'gpu_full_parity' as const satisfies OptimizerExecutionMode,
    label: 'GPU Full Parity',
    description: 'Exact native GPU script runtime with full parity semantics',
    disabled: false,
  }, {
    value: 'cpu_adaptive' as const satisfies OptimizerExecutionMode,
    label: 'CPU Adaptive',
    description: 'Heuristic CPU scout and focused search for large mixed grids',
    disabled: false,
  }, {
    value: 'cpu' as const satisfies OptimizerExecutionMode,
    label: 'CPU',
    description: 'Exact optimizer path on the CPU with rayon parallelism',
    disabled: false,
  },
]
