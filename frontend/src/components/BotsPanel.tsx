import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  api,
  BotResponse,
  BotStats,
  StrategyResponse,
  InputSchemaItem,
  BotOrderRecord,
  BotFillRecord,
  BotLogRecord,
} from '../lib/api'
import TimeframeSelector from './TimeframeSelector'
import { useBotWorkspaceStore } from '../store/botWorkspaceStore'
import { shallow } from 'zustand/shallow'
import { useAppEventsStore } from '../store/appEventsStore'

const DEFAULT_POLL_INTERVAL = 5000
const DEFAULT_HISTORY_LIMIT = 500

const isBotStats = (value: unknown): value is BotStats => {
  if (!value || typeof value !== 'object') return false
  const stats = value as BotStats
  return (
    typeof stats.realized_pnl === 'number' &&
    typeof stats.unrealized_pnl === 'number' &&
    typeof stats.net_pnl === 'number' &&
    typeof stats.position_qty === 'number' &&
    typeof stats.position_avg_price === 'number' &&
    typeof stats.fees_paid === 'number' &&
    typeof stats.orders === 'number' &&
    typeof stats.trades === 'number'
  )
}

export default function BotsPanel() {
  const [bots, setBots] = useState<BotResponse[]>([])
  const [strategies, setStrategies] = useState<StrategyResponse[]>([])
  const [symbols, setSymbols] = useState<string[]>([])
  // timeframes handled by TimeframeSelector component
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
  const [botOrders, setBotOrders] = useState<BotOrderRecord[]>([])
  const [botFills, setBotFills] = useState<BotFillRecord[]>([])
  const [botLogs, setBotLogs] = useState<BotLogRecord[]>([])
  const [isBotDetailsLoading, setIsBotDetailsLoading] = useState(false)
  const [cancelingOrderId, setCancelingOrderId] = useState<string | null>(null)
  const [isClosingPosition, setIsClosingPosition] = useState(false)
  const { selectedBotId, setSelectedBotId } = useBotWorkspaceStore(
    (state) => ({
      selectedBotId: state.selectedBotId,
      setSelectedBotId: state.setSelectedBotId,
    }),
    shallow
  )
  const { lastBotUpdate } = useAppEventsStore(
    (state) => ({ lastBotUpdate: state.lastBotUpdate }),
    shallow
  )

  const selectedStrategy = useMemo(
    () => strategies.find((item) => item.id === strategyId) ?? null,
    [strategies, strategyId]
  )

  const refreshBots = useCallback(async () => {
    const botsRes = await api.listBots()
    setBots(botsRes)
  }, [])


  const loadBotDetails = useCallback(async (botId: string) => {
    setIsBotDetailsLoading(true)
    try {
      const [orders, fills, logs] = await Promise.all([
        api.listBotOrders(botId),
        api.listBotFills(botId),
        api.listBotLogs(botId),
      ])
      setBotOrders(orders)
      setBotFills(fills)
      setBotLogs(logs)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load bot details')
    } finally {
      setIsBotDetailsLoading(false)
    }
  }, [])
  const loadData = async () => {
    setIsLoading(true)
    setError(null)
    try {
      const [botsRes, strategiesRes, symbolsRes] = await Promise.all([
        api.listBots(),
        api.listStrategies(),
        api.getSymbols(),
      ])
      setBots(botsRes)
      setStrategies(strategiesRes)
      setSymbols(symbolsRes.symbols ?? [])
      if (!strategyId && strategiesRes.length > 0) {
        setStrategyId(strategiesRes[0].id)
      }
      if (symbolsRes.symbols?.length) {
        setSymbol(symbolsRes.symbols[0])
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
    if (selectedBotId && !bots.some((bot) => bot.id === selectedBotId)) {
      setSelectedBotId(null)
    }
  }, [bots, selectedBotId, setSelectedBotId])

  useEffect(() => {
    if (!lastBotUpdate) return
    setBots((prev) =>
      prev.map((bot) =>
        bot.id === lastBotUpdate.bot_id
          ? {
              ...bot,
              status: lastBotUpdate.status,
              stats: (isBotStats(lastBotUpdate.stats) ? lastBotUpdate.stats : null) ?? bot.stats,
            }
          : bot
      )
    )
  }, [lastBotUpdate])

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

  useEffect(() => {
    if (!selectedBotId) {
      setBotOrders([])
      setBotFills([])
      setBotLogs([])
      return
    }
    loadBotDetails(selectedBotId)
  }, [selectedBotId, loadBotDetails])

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
      const newBot = await api.createBot({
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
      setSelectedBotId(newBot.id)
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
      await refreshBots()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to start bot')
    }
  }

  const handleStop = async (botId: string) => {
    setError(null)
    try {
      await api.stopBot(botId)
      await refreshBots()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to stop bot')
    }
  }

  const handleCancelOrder = async (orderId: string) => {
    if (!selectedBotId) return
    setCancelingOrderId(orderId)
    setError(null)
    try {
      await api.cancelBotOrder(selectedBotId, orderId)
      await loadBotDetails(selectedBotId)
      await refreshBots()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to cancel order')
    } finally {
      setCancelingOrderId(null)
    }
  }

  const handleClosePosition = async () => {
    if (!selectedBotId) return
    setIsClosingPosition(true)
    setError(null)
    try {
      await api.closeBotPosition(selectedBotId)
      await loadBotDetails(selectedBotId)
      await refreshBots()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to close position')
    } finally {
      setIsClosingPosition(false)
    }
  }

  const selectedBot = useMemo(
    () => bots.find((bot) => bot.id === selectedBotId) ?? null,
    [bots, selectedBotId]
  )

  const formatNumber = (value?: number | null, fractionDigits = 4) => {
    if (value === null || value === undefined || !Number.isFinite(value)) {
      return 'n/a'
    }
    return value.toFixed(fractionDigits)
  }

  const formatLogTime = (timestamp: number) =>
    new Date(timestamp).toLocaleTimeString()

  const formatLogContext = (context: Record<string, unknown>) => {
    const text = JSON.stringify(context)
    if (!text || text === '{}') return ''
    return text.length > 140 ? `${text.slice(0, 140)}...` : text
  }

  const logLevelClass = (level: string) => {
    const normalized = level.toLowerCase()
    if (normalized === 'error') return 'text-red-400'
    if (normalized === 'warn' || normalized === 'warning') return 'text-amber-300'
    return 'text-emerald-300'
  }

  const statusDotClass = (status: string) => {
    const normalized = status.toLowerCase()
    if (normalized === 'running') return 'bg-emerald-400'
    if (normalized === 'starting') return 'bg-amber-300'
    if (normalized === 'stopped') return 'bg-slate-400'
    if (normalized === 'error' || normalized === 'failed') return 'bg-red-400'
    return 'bg-slate-500'
  }

  const isBotRunning =
    selectedBot?.status === 'running' || selectedBot?.status === 'starting'
  const canManagePosition = Boolean(
    selectedBot && Math.abs(selectedBot.stats?.position_qty ?? 0) > 0
  )

  const handleSelectBot = (botId: string) => {
    setSelectedBotId(selectedBotId === botId ? null : botId)
  }

  return (
    <aside className="h-full flex flex-col p-4 gap-4 overflow-y-auto">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <h2 className="text-lg font-semibold">Bots</h2>
          {isLoading && <span className="text-xs text-muted-foreground">Loading...</span>}
        </div>
        <button
          onClick={loadData}
          className="text-xs text-muted-foreground hover:text-foreground disabled:opacity-60"
          disabled={isLoading}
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
            {strategies.length === 0 ? (
              <option value="" disabled>
                No strategies available
              </option>
            ) : (
              strategies.map((strategy) => (
                <option key={strategy.id} value={strategy.id}>
                  {strategy.name}
                </option>
              ))
            )}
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
              {symbols.length === 0 ? (
                <option value="" disabled>
                  No symbols available
                </option>
              ) : (
                symbols.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))
              )}
            </select>
          </div>
          <div className="flex-1">
            <label className="text-xs text-muted-foreground">Timeframe</label>
            <div className="mt-1">
              <TimeframeSelector value={timeframe} onChange={setTimeframe} />
            </div>
          </div>
        </div>
        <div className="flex gap-2">
          <div className="flex-1">
            <label className="text-xs text-muted-foreground">Poll (ms)</label>
            <input
              type="number"
              value={pollInterval}
              onChange={(e) => setPollInterval(parseInt(e.target.value) || DEFAULT_POLL_INTERVAL)}
              min={1000}
              step={500}
              className="mt-1 w-full bg-secondary border border-border rounded px-2 py-1 text-sm"
            />
          </div>
          <div className="flex-1">
            <label className="text-xs text-muted-foreground">History</label>
            <input
              type="number"
              value={historyLimit}
              onChange={(e) => setHistoryLimit(parseInt(e.target.value) || DEFAULT_HISTORY_LIMIT)}
              min={100}
              step={50}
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
        <div
          className="text-xs text-red-400 bg-red-500/10 border border-red-500/30 rounded px-2 py-2"
          role="alert"
        >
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
        {bots.map((bot) => {
          const stats = bot.stats
          const netPnl = stats
            ? Number.isFinite(stats.net_pnl)
              ? stats.net_pnl
              : stats.realized_pnl + stats.unrealized_pnl - stats.fees_paid
            : null
          const isSelected = selectedBotId === bot.id
          const statusValue = bot.status ?? 'unknown'
          const statusNormalized = statusValue.toLowerCase()
          const canStart = !['running', 'starting'].includes(statusNormalized)
          const canStop = ['running', 'starting'].includes(statusNormalized)
          return (
            <div
              key={bot.id}
              className={`border border-border rounded-lg p-3 bg-background/40 ${
                isSelected ? 'ring-1 ring-primary/40' : ''
              }`}
            >
              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-medium">{bot.symbol} - {bot.timeframe}</div>
                  <div className="text-xs text-muted-foreground flex items-center gap-2">
                    <span className={`h-2 w-2 rounded-full ${statusDotClass(statusValue)}`} />
                    Status: {statusValue}
                  </div>
                  {stats && (
                    <div className="text-xs text-muted-foreground">
                      PnL: {formatNumber(netPnl)} - Pos: {formatNumber(stats.position_qty)} @ {formatNumber(stats.position_avg_price)}
                    </div>
                  )}
                </div>
                <div className="flex gap-2">
                  <button
                    onClick={() => handleSelectBot(bot.id)}
                    className="px-2 py-1 text-xs bg-secondary text-foreground rounded"
                  >
                    {isSelected ? 'Hide' : 'Details'}
                  </button>
                  <button
                    onClick={() => handleStart(bot.id)}
                    disabled={!canStart}
                    className="px-2 py-1 text-xs bg-green-600/20 text-green-300 rounded disabled:opacity-60"
                    title={canStart ? 'Start bot' : 'Bot already running'}
                  >
                    Start
                  </button>
                  <button
                    onClick={() => handleStop(bot.id)}
                    disabled={!canStop}
                    className="px-2 py-1 text-xs bg-red-600/20 text-red-300 rounded disabled:opacity-60"
                    title={canStop ? 'Stop bot' : 'Bot not running'}
                  >
                    Stop
                  </button>
                </div>
              </div>
            </div>
          )
        })}
      </div>

      {selectedBot && (
        <div className="border border-border rounded-lg p-3 bg-background/40 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="text-sm font-medium">
                Details: {selectedBot.symbol} - {selectedBot.timeframe}
              </div>
              <div className="text-xs text-muted-foreground">Status: {selectedBot.status}</div>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={handleClosePosition}
                disabled={!canManagePosition || isClosingPosition}
                className="px-2 py-1 text-xs bg-amber-500/20 text-amber-200 rounded disabled:opacity-60"
              >
                {isClosingPosition ? 'Closing...' : 'Close Position'}
              </button>
              <button
                onClick={() => selectedBotId && loadBotDetails(selectedBotId)}
                className="text-xs text-muted-foreground hover:text-foreground"
              >
                Refresh
              </button>
            </div>
          </div>
          {isBotRunning && (
            <div className="text-xs text-muted-foreground">
              Actions apply live while the bot is running.
            </div>
          )}

          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="space-y-1">
              <div className="text-muted-foreground">Realized PnL: {formatNumber(selectedBot.stats?.realized_pnl)}</div>
              <div className="text-muted-foreground">Unrealized PnL: {formatNumber(selectedBot.stats?.unrealized_pnl)}</div>
              <div className="text-muted-foreground">Fees Paid: {formatNumber(selectedBot.stats?.fees_paid)}</div>
              <div className="text-muted-foreground">Trades: {selectedBot.stats?.trades ?? 0}</div>
            </div>
            <div className="space-y-1">
              <div className="text-muted-foreground">Net PnL: {formatNumber(selectedBot.stats?.net_pnl)}</div>
              <div className="text-muted-foreground">Position Qty: {formatNumber(selectedBot.stats?.position_qty)}</div>
              <div className="text-muted-foreground">Avg Price: {formatNumber(selectedBot.stats?.position_avg_price)}</div>
              <div className="text-muted-foreground">Orders: {selectedBot.stats?.orders ?? 0}</div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="space-y-2">
              <div className="text-muted-foreground font-medium">Recent Orders</div>
              {isBotDetailsLoading && <div className="text-muted-foreground">Loading...</div>}
              {!isBotDetailsLoading && botOrders.length === 0 && (
                <div className="text-muted-foreground">No orders yet.</div>
              )}
              {!isBotDetailsLoading && botOrders.length > 0 && (
                <div className="space-y-1">
                  {botOrders.slice(0, 6).map((order) => {
                    const status = order.status.toLowerCase()
                    const canCancel =
                      order.order_id &&
                      (status === 'new' || status === 'partially_filled')
                    return (
                      <div key={order.id} className="flex items-center justify-between gap-2">
                        <span>{order.side.toUpperCase()} {formatNumber(order.qty)}</span>
                        <span>{order.status}</span>
                        <div className="flex items-center gap-2">
                          <span>{formatNumber(order.avg_fill_price ?? order.price)}</span>
                          <button
                            onClick={() => order.order_id && handleCancelOrder(order.order_id)}
                            disabled={!canCancel || cancelingOrderId === order.order_id}
                            className="px-2 py-0.5 text-[10px] bg-secondary text-foreground rounded disabled:opacity-60"
                          >
                            {cancelingOrderId === order.order_id ? '...' : 'Cancel'}
                          </button>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
            <div className="space-y-2">
              <div className="text-muted-foreground font-medium">Recent Fills</div>
              {isBotDetailsLoading && <div className="text-muted-foreground">Loading...</div>}
              {!isBotDetailsLoading && botFills.length === 0 && (
                <div className="text-muted-foreground">No fills yet.</div>
              )}
              {!isBotDetailsLoading && botFills.length > 0 && (
                <div className="space-y-1">
                  {botFills.slice(0, 6).map((fill) => (
                    <div key={fill.id} className="flex justify-between gap-2">
                      <span>{formatNumber(fill.qty)}</span>
                      <span>{formatNumber(fill.price)}</span>
                      <span>{formatNumber(fill.fee)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="space-y-2 text-xs">
            <div className="text-muted-foreground font-medium">Recent Logs</div>
            {isBotDetailsLoading && <div className="text-muted-foreground">Loading...</div>}
            {!isBotDetailsLoading && botLogs.length === 0 && (
              <div className="text-muted-foreground">No logs yet.</div>
            )}
            {!isBotDetailsLoading && botLogs.length > 0 && (
              <div className="max-h-48 overflow-y-auto space-y-1 pr-1">
                {botLogs.slice(0, 20).map((log) => {
                  const contextText = formatLogContext(log.context)
                  return (
                    <div key={log.id} className="flex flex-col gap-0.5">
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] text-muted-foreground">
                          {formatLogTime(log.created_at)}
                        </span>
                        <span className={`text-[10px] uppercase ${logLevelClass(log.level)}`}>
                          {log.level}
                        </span>
                        <span className="text-xs text-foreground">{log.message}</span>
                      </div>
                      {contextText && (
                        <div className="text-[10px] text-muted-foreground">{contextText}</div>
                      )}
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        </div>
      )}

    </aside>
  )
}
