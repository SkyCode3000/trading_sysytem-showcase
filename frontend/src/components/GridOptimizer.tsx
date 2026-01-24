import { useState, useEffect, useMemo, useRef, useCallback } from 'react'
import { useAppStore } from '../store/appStore'
import { shallow } from 'zustand/shallow'
import {
  api,
  GridResult,
  InputSchemaItem,
  OptimizerRunDetailResponse,
  OptimizerRunSummary,
} from '../lib/api'
import { Zap, X, ChevronDown, ChevronUp, Loader2 } from 'lucide-react'
import { useAppEventsStore } from '../store/appEventsStore'
import Button from './ui/Button'
import IconButton from './ui/IconButton'
import Input from './ui/Input'
import Select from './ui/Select'
import { Panel, PanelContent, PanelHeader, PanelTitle } from './ui/Panel'

const SYMBOLS = ['BTCUSDT', 'ETHUSDT', 'BNBUSDT', 'SOLUSDT']
const TIMEFRAMES = ['1m', '5m', '15m', '1h', '4h', '1d']
const SORT_OPTIONS = [
  { value: 'total_return', label: 'Return %' },
  { value: 'sharpe', label: 'Sharpe Ratio' },
  { value: 'profit_factor', label: 'Profit Factor' },
  { value: 'win_rate', label: 'Win Rate' },
  { value: 'min_drawdown', label: 'Min Drawdown' },
]

const EXEC_MODES = [
  { value: 'cpu', label: 'CPU (Parallel)', description: 'Uses all CPU cores with rayon' },
  { value: 'hybrid', label: 'Hybrid (GPU+CPU)', description: 'GPU indicators + CPU strategy' },
  { value: 'gpu', label: 'Full GPU', description: 'Only for SMA crossover strategies' },
]

const toLocalDateInput = (timestamp: number) => {
  const date = new Date(timestamp)
  if (Number.isNaN(date.getTime())) return ''
  const offset = date.getTimezoneOffset() * 60_000
  return new Date(timestamp - offset).toISOString().slice(0, 16)
}

const parseDateInput = (value: string) => {
  if (!value) return null
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return null
  return date.getTime()
}

interface ParamOverride {
  enabled: boolean
  min: number
  max: number
  step: number
}

interface GridOptimizerProps {
  onClose?: () => void
  embedded?: boolean
  onSelectResult?: (result: GridResult) => void
}

export default function GridOptimizer({ onClose, embedded, onSelectResult }: GridOptimizerProps) {
  const { strategies, currentStrategy } = useAppStore(
    (state) => ({
      strategies: state.strategies,
      currentStrategy: state.currentStrategy,
    }),
    shallow
  )
  
  const [selectedSymbols, setSelectedSymbols] = useState<string[]>(['BTCUSDT'])
  const [selectedTimeframes, setSelectedTimeframes] = useState<string[]>(['1h'])
  const [topK, setTopK] = useState(20)
  const [sortBy, setSortBy] = useState('total_return')
  const [execMode, setExecMode] = useState<'cpu' | 'hybrid' | 'gpu'>('cpu')
  const [paramOverrides, setParamOverrides] = useState<Record<string, ParamOverride>>({})
  const [inputSchema, setInputSchema] = useState<InputSchemaItem[]>([])
  const [results, setResults] = useState<GridResult[]>([])
  const [totalConfigs, setTotalConfigs] = useState(0)
  const [executionTime, setExecutionTime] = useState(0)
  const [isRunning, setIsRunning] = useState(false)
  const [isLoadingInputs, setIsLoadingInputs] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [showParams, setShowParams] = useState(true)
  const [activeRunId, setActiveRunId] = useState<string | null>(null)
  const [runStatus, setRunStatus] = useState<string | null>(null)
  const [runProgress, setRunProgress] = useState<number | null>(null)
  const [runError, setRunError] = useState<string | null>(null)
  const [runHistory, setRunHistory] = useState<OptimizerRunSummary[]>([])
  const [isLoadingRuns, setIsLoadingRuns] = useState(false)
  const [rangeFrom, setRangeFrom] = useState<string>('')
  const [rangeTo, setRangeTo] = useState<string>('')
  const [selectedStrategyId, setSelectedStrategyId] = useState<string | null>(null)

  const [selectedIndex, setSelectedIndex] = useState<number | null>(null)
  const lastDetailRunIdRef = useRef<string | null>(null)
  const { optimizerRuns, lastOptimizerUpdate } = useAppEventsStore(
    (state) => ({
      optimizerRuns: state.optimizerRuns,
      lastOptimizerUpdate: state.lastOptimizerUpdate,
    }),
    shallow
  )

  const selectedStrategy = useMemo(
    () => strategies.find((item) => item.id === selectedStrategyId) ?? null,
    [strategies, selectedStrategyId]
  )

  const activeRunUpdate = useMemo(
    () => (activeRunId ? optimizerRuns[activeRunId] ?? null : null),
    [activeRunId, optimizerRuns]
  )

  useEffect(() => {
    if (!lastOptimizerUpdate) return
    setRunHistory((prev) => {
      const index = prev.findIndex((run) => run.id === lastOptimizerUpdate.run_id)
      if (index === -1) {
        return [
          {
            id: lastOptimizerUpdate.run_id,
            status: lastOptimizerUpdate.status,
            total_configs: lastOptimizerUpdate.total_configs ?? null,
            processed_configs: lastOptimizerUpdate.processed_configs ?? null,
            progress: lastOptimizerUpdate.progress ?? null,
            execution_time_ms: lastOptimizerUpdate.execution_time_ms ?? null,
            created_at: Date.now(),
            queued_at: lastOptimizerUpdate.queued_at ?? Date.now(),
            started_at: lastOptimizerUpdate.started_at ?? null,
            finished_at: lastOptimizerUpdate.finished_at ?? null,
          },
          ...prev,
        ]
      }
      const next = prev.slice()
      const existing = next[index]
      next[index] = {
        ...existing,
        status: lastOptimizerUpdate.status,
        processed_configs: lastOptimizerUpdate.processed_configs ?? existing.processed_configs,
        total_configs: lastOptimizerUpdate.total_configs ?? existing.total_configs,
        progress: lastOptimizerUpdate.progress ?? existing.progress,
        execution_time_ms: lastOptimizerUpdate.execution_time_ms ?? existing.execution_time_ms,
        finished_at: lastOptimizerUpdate.finished_at ?? existing.finished_at ?? null,
        started_at: lastOptimizerUpdate.started_at ?? existing.started_at ?? null,
      }
      return next
    })
  }, [lastOptimizerUpdate])

  const loadInputs = useCallback(async () => {
    if (!selectedStrategy) {
      setInputSchema([])
      setParamOverrides({})
      setError('Select a saved strategy to extract inputs')
      return
    }
    setIsLoadingInputs(true)
    setError(null)
    try {
      const response = await api.extractInputs(selectedStrategy.code)
      setInputSchema(response.inputs)
      
      // Initialize param overrides with defaults
      const newOverrides: Record<string, ParamOverride> = {}
      for (const input of response.inputs) {
        const defaultVal = typeof input.default_value === 'number' ? input.default_value : 0
        newOverrides[input.id] = {
          enabled: true, // Enable by default for optimization
          min: input.min ?? Math.max(1, Math.floor(defaultVal * 0.5)),
          max: input.max ?? Math.ceil(defaultVal * 2),
          step: input.step ?? (Math.max(1, Math.floor(defaultVal * 0.1)) || 1),
        }
      }
      setParamOverrides(newOverrides)
      
      if (!response.is_strategy) {
        setError('Warning: This script is not a strategy. Grid optimization requires strategy.entry/exit calls.')
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to extract inputs')
    } finally {
      setIsLoadingInputs(false)
    }
  }, [selectedStrategy, setError, setInputSchema, setIsLoadingInputs, setParamOverrides])

  const loadRuns = useCallback(async () => {
    setIsLoadingRuns(true)
    try {
      const response = await api.optimizerList()
      setRunHistory(response.runs || [])
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load optimizer runs')
    } finally {
      setIsLoadingRuns(false)
    }
  }, [setError, setIsLoadingRuns, setRunHistory])

  const applyRunDetail = useCallback((detail: OptimizerRunDetailResponse) => {
    const result = detail.result
    setResults(result?.results ?? [])
    setTotalConfigs(result?.total_configs ?? detail.total_configs ?? 0)
    setExecutionTime(result?.execution_time_ms ?? detail.execution_time_ms ?? 0)
    setRunStatus(detail.status)
    setRunError(detail.error ?? null)
    setSelectedIndex(null)
    if (detail.request?.range?.from && detail.request?.range?.to) {
      setRangeFrom(toLocalDateInput(detail.request.range.from))
      setRangeTo(toLocalDateInput(detail.request.range.to))
    }
  }, [setExecutionTime, setRangeFrom, setRangeTo, setResults, setRunError, setRunStatus, setSelectedIndex, setTotalConfigs])

  const loadRunDetail = useCallback(async (runId: string) => {
    try {
      const detail = await api.optimizerGet(runId)
      applyRunDetail(detail)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load optimizer run')
    }
  }, [applyRunDetail, setError])

  useEffect(() => {
    if (!activeRunUpdate) return
    setRunStatus(activeRunUpdate.status)
    setRunError(activeRunUpdate.error ?? null)
    const status = activeRunUpdate.status
    setIsRunning(status === 'running' || status === 'queued' || status === 'canceling')
    const progress =
      activeRunUpdate.progress ??
      (activeRunUpdate.processed_configs && activeRunUpdate.total_configs
        ? activeRunUpdate.processed_configs / activeRunUpdate.total_configs
        : null)
    setRunProgress(progress)
    if (activeRunUpdate.total_configs) {
      setTotalConfigs(activeRunUpdate.total_configs)
    }
    if (activeRunUpdate.execution_time_ms) {
      setExecutionTime(activeRunUpdate.execution_time_ms)
    }

    if (status === 'completed' && activeRunId && lastDetailRunIdRef.current !== activeRunId) {
      lastDetailRunIdRef.current = activeRunId
      loadRunDetail(activeRunId)
    } else if (status === 'failed' || status === 'canceled') {
      setIsRunning(false)
    }
  }, [activeRunUpdate, activeRunId, loadRunDetail])

  // Extract inputs from code on mount or change
  useEffect(() => {
    loadInputs()
  }, [loadInputs])

  useEffect(() => {
    loadRuns()
  }, [loadRuns])

  useEffect(() => {
    if (selectedStrategyId) return
    if (currentStrategy?.id) {
      setSelectedStrategyId(currentStrategy.id)
    } else if (strategies.length > 0) {
      setSelectedStrategyId(strategies[0].id)
    }
  }, [currentStrategy, selectedStrategyId, strategies])

  const toggleSymbol = (symbol: string) => {
    setSelectedSymbols(prev => 
      prev.includes(symbol) 
        ? prev.filter(s => s !== symbol)
        : [...prev, symbol]
    )
  }

  const toggleTimeframe = (tf: string) => {
    setSelectedTimeframes(prev => 
      prev.includes(tf) 
        ? prev.filter(t => t !== tf)
        : [...prev, tf]
    )
  }

  const updateParamOverride = (id: string, field: keyof ParamOverride, value: number | boolean) => {
    setParamOverrides(prev => ({
      ...prev,
      [id]: { ...prev[id], [field]: value }
    }))
  }

  const handleRun = async () => {
    if (!selectedStrategy) {
      setError('Select a saved strategy to run optimization')
      return
    }
    if (selectedSymbols.length === 0 || selectedTimeframes.length === 0) {
      setError('Select at least one symbol and timeframe')
      return
    }

    // Check if at least one param is enabled
    const enabledParams = Object.entries(paramOverrides).filter(([, o]) => o.enabled)
    if (enabledParams.length === 0) {
      setError('Enable at least one parameter to optimize')
      return
    }

    setIsRunning(true)
    setError(null)
    setResults([])
    setRunError(null)

    try {
      const overrides: Record<string, { min: number; max: number; step: number }> = {}
      for (const [id, override] of Object.entries(paramOverrides)) {
        if (override.enabled) {
          overrides[id] = { min: override.min, max: override.max, step: override.step }
        }
      }

      const from = parseDateInput(rangeFrom)
      const to = parseDateInput(rangeTo)
      const range = from && to ? { from, to } : undefined

      const response = await api.optimizerRun({
        request: {
          code: selectedStrategy.code,
          symbols: selectedSymbols,
          timeframes: selectedTimeframes,
          range,
          param_overrides: overrides,
          top_k: topK,
          sort_by: sortBy,
          execution_mode: execMode,
        },
      })

      setActiveRunId(response.run_id)
      setRunStatus(response.status)
      setRunProgress(0)
      lastDetailRunIdRef.current = null
      setRunHistory((prev) => [
        {
          id: response.run_id,
          status: response.status,
          created_at: Date.now(),
          queued_at: response.queued_at,
        },
        ...prev,
      ])
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Optimization failed')
      setIsRunning(false)
    }
  }

  const handleCancel = async () => {
    if (!activeRunId) return
    setRunStatus('canceling')
    try {
      const response = await api.optimizerCancel(activeRunId)
      setRunStatus(response.status)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to cancel optimizer run')
    }
  }

  const handleSelectRun = async (runId: string) => {
    setActiveRunId(runId)
    setSelectedIndex(null)
    lastDetailRunIdRef.current = null
    await loadRunDetail(runId)
  }

  const content = (
    <Panel
      className={`overflow-hidden flex flex-col ${
        embedded ? 'h-full' : 'w-[90vw] max-w-5xl max-h-[90vh]'
      }`}
    >
      <PanelHeader className="px-4 py-4">
        <PanelTitle className="text-lg font-bold flex items-center gap-2">
          <Zap className="text-[hsl(var(--tv-amber))]" size={20} />
          Grid Optimizer
        </PanelTitle>
        {onClose && !embedded && (
          <IconButton icon={<X size={20} />} onClick={onClose} title="Close" />
        )}
      </PanelHeader>

      <PanelContent className="flex-1 overflow-auto space-y-4">
        <Panel>
          <PanelContent className="space-y-2">
            <div className="text-sm font-medium">Strategy</div>
            {strategies.length === 0 ? (
              <div className="text-sm text-muted-foreground">
                No saved strategies. Save one in the editor first.
              </div>
            ) : (
              <Select
                value={selectedStrategyId ?? ''}
                onChange={(event) => setSelectedStrategyId(event.target.value)}
                aria-label="Saved strategy"
              >
                <option value="" disabled>
                  Select a strategy
                </option>
                {strategies.map((strategy) => (
                  <option key={strategy.id} value={strategy.id}>
                    {strategy.name}
                  </option>
                ))}
              </Select>
            )}
          </PanelContent>
        </Panel>

        <Panel>
          <PanelContent className="grid grid-cols-2 gap-4">
            <div>
              <label className="text-sm font-medium mb-2 block">Symbols</label>
              <div className="flex flex-wrap gap-2">
                {SYMBOLS.map((s) => (
                  <Button
                    key={s}
                    onClick={() => toggleSymbol(s)}
                    variant={selectedSymbols.includes(s) ? 'primary' : 'secondary'}
                    size="sm"
                    className="px-3 py-1 text-sm"
                  >
                    {s}
                  </Button>
                ))}
              </div>
            </div>
            <div>
              <label className="text-sm font-medium mb-2 block">Timeframes</label>
              <div className="flex flex-wrap gap-2">
                {TIMEFRAMES.map((tf) => (
                  <Button
                    key={tf}
                    onClick={() => toggleTimeframe(tf)}
                    variant={selectedTimeframes.includes(tf) ? 'primary' : 'secondary'}
                    size="sm"
                    className="px-3 py-1 text-sm"
                  >
                    {tf}
                  </Button>
                ))}
              </div>
            </div>
          </PanelContent>
        </Panel>

        <Panel>
          <PanelContent className="grid grid-cols-2 gap-4">
            <div>
              <label className="text-sm font-medium mb-2 block">From</label>
              <Input
                type="datetime-local"
                value={rangeFrom}
                onChange={(e) => setRangeFrom(e.target.value)}
              />
            </div>
            <div>
              <label className="text-sm font-medium mb-2 block">To</label>
              <Input
                type="datetime-local"
                value={rangeTo}
                onChange={(e) => setRangeTo(e.target.value)}
              />
            </div>
          </PanelContent>
        </Panel>

          <Panel>
            <button
              onClick={() => setShowParams(!showParams)}
              className="w-full flex items-center justify-between px-4 py-3 hover:bg-secondary/50"
            >
              <span className="font-medium">
                Parameter Ranges {inputSchema.length > 0 && `(${inputSchema.length})`}
              </span>
              {isLoadingInputs ? (
                <Loader2 size={16} className="animate-spin" />
              ) : showParams ? (
                <ChevronUp size={16} />
              ) : (
                <ChevronDown size={16} />
              )}
            </button>
            {showParams && (
              <PanelContent className="border-t border-border space-y-3">
                {inputSchema.map((input) => (
                  <div key={input.id} className="flex items-center gap-4">
                    <label className="flex items-center gap-2 min-w-32">
                      <input
                        type="checkbox"
                        checked={paramOverrides[input.id]?.enabled ?? false}
                        onChange={(e) =>
                          updateParamOverride(input.id, 'enabled', e.target.checked)
                        }
                        className="rounded"
                      />
                      <span className="text-sm">{input.title || input.id}</span>
                    </label>
                    {paramOverrides[input.id]?.enabled && (
                      <div className="flex items-center gap-2 text-sm">
                        <Input
                          type="number"
                          value={paramOverrides[input.id]?.min ?? 0}
                          onChange={(e) =>
                            updateParamOverride(input.id, 'min', parseFloat(e.target.value))
                          }
                          size="sm"
                          className="w-20"
                          placeholder="Min"
                        />
                        <span>to</span>
                        <Input
                          type="number"
                          value={paramOverrides[input.id]?.max ?? 100}
                          onChange={(e) =>
                            updateParamOverride(input.id, 'max', parseFloat(e.target.value))
                          }
                          size="sm"
                          className="w-20"
                          placeholder="Max"
                        />
                        <span>step</span>
                        <Input
                          type="number"
                          value={paramOverrides[input.id]?.step ?? 1}
                          onChange={(e) =>
                            updateParamOverride(input.id, 'step', parseFloat(e.target.value))
                          }
                          size="sm"
                          className="w-16"
                          placeholder="Step"
                        />
                      </div>
                    )}
                  </div>
                ))}
              </PanelContent>
            )}
          </Panel>

          <Panel>
            <PanelContent className="flex items-center gap-4 flex-wrap">
              <div>
                <label className="text-sm font-medium mr-2">Mode:</label>
                <Select
                  value={execMode}
                  onChange={(e) => setExecMode(e.target.value as 'cpu' | 'hybrid' | 'gpu')}
                  className="px-2 py-1 text-sm"
                  title={EXEC_MODES.find((m) => m.value === execMode)?.description}
                >
                  {EXEC_MODES.map((mode) => (
                    <option key={mode.value} value={mode.value}>
                      {mode.label}
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <label className="text-sm font-medium mr-2">Top K:</label>
                <Input
                  type="number"
                  value={topK}
                  onChange={(e) => setTopK(parseInt(e.target.value) || 20)}
                  size="sm"
                  className="w-20"
                />
              </div>
              <div>
                <label className="text-sm font-medium mr-2">Sort by:</label>
                <Select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value)}
                  className="px-2 py-1 text-sm"
                >
                  {SORT_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </Select>
              </div>
              {runStatus && (
                <div className="text-sm text-muted-foreground">
                  Status: <span className="text-foreground">{runStatus}</span>
                </div>
              )}
              <Button
                onClick={handleRun}
                disabled={isRunning || !selectedStrategy}
                variant="primary"
                size="md"
              >
                <Zap size={16} />
                {isRunning ? 'Queued...' : 'Run Optimization'}
              </Button>
              {isRunning && (
                <Button onClick={handleCancel} variant="outline" size="md">
                  Cancel
                </Button>
              )}
            </PanelContent>
          </Panel>

          {isRunning && (
            <Panel>
              <PanelContent className="flex items-center gap-3">
                <div className="flex-1 h-2 bg-secondary rounded overflow-hidden">
                  <div
                    className="h-2 bg-primary transition-all"
                    style={{ width: `${Math.round((runProgress ?? 0) * 100)}%` }}
                  />
                </div>
                <div className="text-xs text-muted-foreground w-12 text-right">
                  {Math.round((runProgress ?? 0) * 100)}%
                </div>
              </PanelContent>
            </Panel>
          )}

          {(error || runError) && (
            <div className="p-3 bg-[hsl(var(--tv-red)/0.15)] border border-[hsl(var(--tv-red)/0.4)] rounded text-[hsl(var(--tv-red))] text-sm">
              {error ?? runError}
            </div>
          )}

          {results.length > 0 && (
            <Panel>
              <PanelHeader className="px-4 py-3">
                <PanelTitle>
                  Results ({results.length} of {totalConfigs} configs)
                </PanelTitle>
                <span className="text-sm text-muted-foreground">{executionTime}ms</span>
              </PanelHeader>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-secondary">
                    <tr>
                      <th className="px-3 py-2 text-left">#</th>
                      <th className="px-3 py-2 text-left">Symbol</th>
                      <th className="px-3 py-2 text-left">TF</th>
                      <th className="px-3 py-2 text-left">Params</th>
                      <th className="px-3 py-2 text-right">Return %</th>
                      <th className="px-3 py-2 text-right">Trades</th>
                      <th className="px-3 py-2 text-right">Win %</th>
                      <th className="px-3 py-2 text-right">DD %</th>
                      <th className="px-3 py-2 text-right">Sharpe</th>
                      <th className="px-3 py-2 text-right">PF</th>
                    </tr>
                  </thead>
                  <tbody>
                    {results.map((r, i) => (
                      <tr
                        key={i}
                        className={`border-t border-border hover:bg-secondary/50 ${
                          selectedIndex === i ? 'bg-secondary/60' : ''
                        }`}
                        onClick={() => {
                          setSelectedIndex(i)
                          onSelectResult?.(r)
                        }}
                      >
                        <td className="px-3 py-2">{i + 1}</td>
                        <td className="px-3 py-2">{r.symbol}</td>
                        <td className="px-3 py-2">{r.timeframe}</td>
                        <td className="px-3 py-2 font-mono text-xs">
                          {Object.entries(r.inputs)
                            .map(([k, v]) => `${k}=${v}`)
                            .join(', ')}
                        </td>
                        <td
                          className={`px-3 py-2 text-right ${
                            r.total_return_pct >= 0
                              ? 'text-[hsl(var(--tv-green))]'
                              : 'text-[hsl(var(--tv-red))]'
                          }`}
                        >
                          {r.total_return_pct.toFixed(2)}%
                        </td>
                        <td className="px-3 py-2 text-right">{r.num_trades}</td>
                        <td className="px-3 py-2 text-right">
                          {(r.win_rate * 100).toFixed(1)}%
                        </td>
                        <td className="px-3 py-2 text-right text-[hsl(var(--tv-red))]">
                          {r.max_drawdown_pct.toFixed(2)}%
                        </td>
                        <td className="px-3 py-2 text-right">{r.sharpe_ratio.toFixed(2)}</td>
                        <td className="px-3 py-2 text-right">{r.profit_factor.toFixed(2)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Panel>
          )}

          <Panel>
            <PanelHeader className="px-4 py-3">
              <PanelTitle>Run History</PanelTitle>
              {isLoadingRuns && (
                <span className="text-xs text-muted-foreground">Loading...</span>
              )}
            </PanelHeader>
            {runHistory.length === 0 ? (
              <PanelContent className="text-sm text-muted-foreground">
                No runs yet.
              </PanelContent>
            ) : (
              <div className="divide-y divide-border">
                {runHistory.map((run) => (
                  <button
                    key={run.id}
                    type="button"
                    onClick={() => handleSelectRun(run.id)}
                    className={`w-full text-left px-4 py-3 text-sm hover:bg-secondary/50 ${
                      run.id === activeRunId ? 'bg-secondary/60' : ''
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <div className="font-medium">{run.name ?? run.id.slice(0, 8)}</div>
                      <div className="text-xs text-muted-foreground">{run.status}</div>
                    </div>
                    <div className="text-xs text-muted-foreground mt-1">
                      {run.total_configs ? `${run.total_configs} configs` : 'Pending'}
                      {run.execution_time_ms ? ` - ${run.execution_time_ms}ms` : ''}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </Panel>
      </PanelContent>
    </Panel>
  )

  if (embedded) {
    return <div className="h-full">{content}</div>
  }

  return (
    <div className="fixed inset-0 bg-[hsl(var(--shadow)/0.7)] flex items-center justify-center z-50">
      {content}
    </div>
  )
}
