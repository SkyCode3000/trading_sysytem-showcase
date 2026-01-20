import { useEffect, useMemo, useState } from 'react'
import { api, BotResponse, StrategyResponse, InputSchemaItem } from '../lib/api'

const DEFAULT_POLL_INTERVAL = 5000
const DEFAULT_HISTORY_LIMIT = 500

export default function BotsPanel() {
  const [bots, setBots] = useState<BotResponse[]>([])
  const [strategies, setStrategies] = useState<StrategyResponse[]>([])
  const [symbols, setSymbols] = useState<string[]>([])
  const [timeframes, setTimeframes] = useState<string[]>([])
  const [strategyId, setStrategyId] = useState<string | null>(null)
  const [symbol, setSymbol] = useState<string>('BTCUSDT')
  const [timeframe, setTimeframe] = useState<string>('1h')
  const [inputSchema, setInputSchema] = useState<InputSchemaItem[]>([])
  const [inputValues, setInputValues] = useState<Record<string, unknown>>({})
  const [pollInterval, setPollInterval] = useState(DEFAULT_POLL_INTERVAL)
  const [historyLimit, setHistoryLimit] = useState(DEFAULT_HISTORY_LIMIT)
  const [error, setError] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(false)
  const [isCreating, setIsCreating] = useState(false)

  const selectedStrategy = useMemo(
    () => strategies.find((item) => item.id === strategyId) ?? null,
    [strategies, strategyId]
  )

  const loadData = async () => {
    setIsLoading(true)
    setError(null)
    try {
      const [botsRes, strategiesRes, symbolsRes, timeframesRes] = await Promise.all([
        api.listBots(),
        api.listStrategies(),
        api.getSymbols(),
        api.getTimeframes(),
      ])
      setBots(botsRes)
      setStrategies(strategiesRes)
      setSymbols(symbolsRes.symbols ?? [])
      setTimeframes(timeframesRes.timeframes ?? [])
      if (!strategyId && strategiesRes.length > 0) {
        setStrategyId(strategiesRes[0].id)
      }
      if (symbolsRes.symbols?.length) {
        setSymbol(symbolsRes.symbols[0])
      }
      if (timeframesRes.timeframes?.length) {
        setTimeframe(timeframesRes.timeframes[0])
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load bots')
    } finally {
      setIsLoading(false)
    }
  }

  useEffect(() => {
    loadData()
  }, [])

  useEffect(() => {
    const loadInputs = async () => {
      if (!selectedStrategy) {
        setInputSchema([])
        setInputValues({})
        return
      }
      try {
        const response = await api.extractInputs(selectedStrategy.code)
        setInputSchema(response.inputs)
        const defaults = Object.fromEntries(
          response.inputs.map((input) => [input.id, input.default_value])
        )
        setInputValues(defaults)
        if (!response.is_strategy) {
          setError('Selected script is not a strategy. Bot will ignore entries.')
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load inputs')
      }
    }
    loadInputs()
  }, [selectedStrategy])

  const updateInputValue = (id: string, value: unknown) => {
    setInputValues((prev) => ({ ...prev, [id]: value }))
  }

  const handleCreate = async () => {
    if (!strategyId) {
      setError('Select a strategy')
      return
    }
    setIsCreating(true)
    setError(null)
    try {
      await api.createBot({
        strategy_id: strategyId,
        symbol,
        timeframe,
        mode: 'strategy',
        config: {
          inputs: inputValues,
          poll_interval_ms: pollInterval,
          history_limit: historyLimit,
        },
      })
      await loadData()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create bot')
    } finally {
      setIsCreating(false)
    }
  }

  const handleStart = async (botId: string) => {
    setError(null)
    try {
      await api.startBot(botId)
      await loadData()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to start bot')
    }
  }

  const handleStop = async (botId: string) => {
    setError(null)
    try {
      await api.stopBot(botId)
      await loadData()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to stop bot')
    }
  }

  return (
    <aside className="h-full flex flex-col p-4 gap-4 overflow-y-auto">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">Bots</h2>
        <button
          onClick={loadData}
          className="text-xs text-muted-foreground hover:text-foreground"
        >
          Refresh
        </button>
      </div>

      <div className="space-y-3">
        <div>
          <label className="text-xs text-muted-foreground">Strategy</label>
          <select
            value={strategyId ?? ''}
            onChange={(e) => setStrategyId(e.target.value)}
            className="mt-1 w-full bg-secondary border border-border rounded px-2 py-1 text-sm"
          >
            {strategies.map((strategy) => (
              <option key={strategy.id} value={strategy.id}>
                {strategy.name}
              </option>
            ))}
          </select>
        </div>
        <div className="flex gap-2">
          <div className="flex-1">
            <label className="text-xs text-muted-foreground">Symbol</label>
            <select
              value={symbol}
              onChange={(e) => setSymbol(e.target.value)}
              className="mt-1 w-full bg-secondary border border-border rounded px-2 py-1 text-sm"
            >
              {symbols.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </div>
          <div className="flex-1">
            <label className="text-xs text-muted-foreground">Timeframe</label>
            <select
              value={timeframe}
              onChange={(e) => setTimeframe(e.target.value)}
              className="mt-1 w-full bg-secondary border border-border rounded px-2 py-1 text-sm"
            >
              {timeframes.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div className="flex gap-2">
          <div className="flex-1">
            <label className="text-xs text-muted-foreground">Poll (ms)</label>
            <input
              type="number"
              value={pollInterval}
              onChange={(e) => setPollInterval(parseInt(e.target.value) || DEFAULT_POLL_INTERVAL)}
              className="mt-1 w-full bg-secondary border border-border rounded px-2 py-1 text-sm"
            />
          </div>
          <div className="flex-1">
            <label className="text-xs text-muted-foreground">History</label>
            <input
              type="number"
              value={historyLimit}
              onChange={(e) => setHistoryLimit(parseInt(e.target.value) || DEFAULT_HISTORY_LIMIT)}
              className="mt-1 w-full bg-secondary border border-border rounded px-2 py-1 text-sm"
            />
          </div>
        </div>
      </div>

      {inputSchema.length > 0 && (
        <div className="border border-border rounded-lg p-3 space-y-3 bg-background/40">
          <h3 className="text-sm font-medium">Strategy Inputs</h3>
          {inputSchema.map((input) => {
            const value = inputValues[input.id] ?? input.default_value
            if (input.options && input.options.length > 0) {
              return (
                <div key={input.id} className="space-y-1">
                  <label className="text-xs text-muted-foreground">{input.title || input.id}</label>
                  <select
                    value={String(value)}
                    onChange={(e) => updateInputValue(input.id, e.target.value)}
                    className="w-full bg-secondary border border-border rounded px-2 py-1 text-sm"
                  >
                    {input.options.map((opt) => (
                      <option key={String(opt)} value={String(opt)}>
                        {String(opt)}
                      </option>
                    ))}
                  </select>
                </div>
              )
            }
            if (input.param_type === 'bool' || input.param_type === 'boolean') {
              return (
                <label key={input.id} className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={Boolean(value)}
                    onChange={(e) => updateInputValue(input.id, e.target.checked)}
                  />
                  {input.title || input.id}
                </label>
              )
            }
            const numericValue = typeof value === 'number' ? value : Number(value)
            const isNumeric = Number.isFinite(numericValue)
            return (
              <div key={input.id} className="space-y-1">
                <label className="text-xs text-muted-foreground">{input.title || input.id}</label>
                <input
                  type={isNumeric ? 'number' : 'text'}
                  value={isNumeric ? numericValue : String(value ?? '')}
                  min={input.min}
                  max={input.max}
                  step={input.step ?? 1}
                  onChange={(e) =>
                    updateInputValue(
                      input.id,
                      isNumeric ? Number(e.target.value) : e.target.value
                    )
                  }
                  className="w-full bg-secondary border border-border rounded px-2 py-1 text-sm"
                />
              </div>
            )
          })}
        </div>
      )}

      {error && (
        <div className="text-xs text-red-400 bg-red-500/10 border border-red-500/30 rounded px-2 py-2">
          {error}
        </div>
      )}

      <button
        onClick={handleCreate}
        disabled={isCreating || isLoading || !strategyId}
        className="w-full bg-primary text-primary-foreground rounded px-3 py-2 text-sm disabled:opacity-60"
      >
        {isCreating ? 'Creating...' : 'Create Bot'}
      </button>

      <div className="space-y-3">
        <h3 className="text-sm font-medium text-muted-foreground">Active Bots</h3>
        {bots.length === 0 && (
          <p className="text-xs text-muted-foreground">No bots created yet.</p>
        )}
        {bots.map((bot) => (
          <div key={bot.id} className="border border-border rounded-lg p-3 bg-background/40">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-sm font-medium">{bot.symbol} · {bot.timeframe}</div>
                <div className="text-xs text-muted-foreground">Status: {bot.status}</div>
              </div>
              <div className="flex gap-2">
                <button
                  onClick={() => handleStart(bot.id)}
                  className="px-2 py-1 text-xs bg-green-600/20 text-green-300 rounded"
                >
                  Start
                </button>
                <button
                  onClick={() => handleStop(bot.id)}
                  className="px-2 py-1 text-xs bg-red-600/20 text-red-300 rounded"
                >
                  Stop
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>
    </aside>
  )
}
