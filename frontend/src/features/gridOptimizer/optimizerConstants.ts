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
    value: 'cpu_adaptive' as const satisfies OptimizerExecutionMode,
    label: 'CPU Adaptive',
    description: 'Default strategy scan with health, regime and focused search diagnostics',
    disabled: false,
  }, {
    value: 'cpu' as const satisfies OptimizerExecutionMode,
    label: 'CPU Exact',
    description: 'Full exact CPU grid for final verification and small parameter spaces',
    disabled: false,
  }, {
    value: 'gpu_fast' as const satisfies OptimizerExecutionMode,
    label: 'GPU Fast',
    description: 'High-throughput GPU screening path',
    disabled: false,
  }, {
    value: 'gpu_full_parity' as const satisfies OptimizerExecutionMode,
    label: 'GPU Exact',
    description: 'Full-parity native GPU runtime when GPU parity is ready',
    disabled: false,
  },
]
