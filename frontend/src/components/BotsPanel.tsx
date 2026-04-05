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
import {
  loadSymbols,
  loadTimeframes,
  peekCachedTimeframes,
} from '../lib/marketMetadata'
import { loadStrategies, peekCachedStrategies } from '../lib/strategyCatalog'
import TimeframeSelector from './TimeframeSelector'
import { useBotWorkspaceStore } from '../store/botWorkspaceStore'
import { shallow } from 'zustand/shallow'
import { useAppEventsStore } from '../store/appEventsStore'
import { useBotDraftStore } from '../store/botDraftStore'
import Button from './ui/Button'
import Input from './ui/Input'
import Select from './ui/Select'
import { Panel, PanelContent, PanelHeader, PanelTitle } from './ui/Panel'
import { NumericInput } from './settings/SettingsControls'
import {
  colorValueToHex,
  getInputSelectOptions,
  hexToColorValue,
  localInputValueToTimestamp,
  resolveInputParamType,
  resolveTypedInputOptionValue,
  timestampToLocalInputValue,
} from '../lib/pineInputs'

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

type BotsPanelProps = {
  showDetails?: boolean
}

export default function BotsPanel({ showDetails = true }: BotsPanelProps) {
  const [bots, setBots] = useState<BotResponse[]>([])
  const [strategies, setStrategies] = useState<StrategyResponse[]>(
    () => peekCachedStrategies() ?? []
  )
  const [symbols, setSymbols] = useState<string[]>([])
  const [availableInputTimeframes, setAvailableInputTimeframes] = useState<string[]>(
    () => peekCachedTimeframes() ?? []
  )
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
  const { draft, clearDraft } = useBotDraftStore(
    (state) => ({ draft: state.draft, clearDraft: state.clearDraft }),
    shallow
  )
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
  const loadData = useCallback(async (force = false) => {
    setIsLoading(true)
    setError(null)
    try {
      const [botsRes, strategiesRes, symbolsRes, timeframesRes] = await Promise.all([
        api.listBots(),
        loadStrategies({ maxAgeMs: force ? 0 : 60 * 1000, force }),
        loadSymbols({ maxAgeMs: 60 * 1000 }),
        loadTimeframes({ maxAgeMs: 60 * 1000 }).catch(() => peekCachedTimeframes() ?? []),
      ])
      setBots(botsRes)
      setStrategies(strategiesRes)
      setSymbols(symbolsRes)
      setAvailableInputTimeframes(timeframesRes)
      setStrategyId((current) => {
        if (current && strategiesRes.some((strategy) => strategy.id === current)) {
          return current
        }
        return strategiesRes[0]?.id ?? null
      })
      if (symbolsRes.length > 0) {
        setSymbol((current) => (symbolsRes.includes(current) ? current : symbolsRes[0]))
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load bots')
    } finally {
      setIsLoading(false)
    }
  }, [
    setBots,
    setStrategies,
    setSymbols,
    setIsLoading,
    setError,
  ])

  useEffect(() => {
    void loadData()
  }, [loadData])

  useEffect(() => {
    if (selectedBotId && !bots.some((bot) => bot.id === selectedBotId)) {
      setSelectedBotId(null)
    }
  }, [bots, selectedBotId, setSelectedBotId])

  useEffect(() => {
    if (!selectedBotId && bots.length > 0) {
      setSelectedBotId(bots[0].id)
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
    if (!draft || strategies.length === 0) return
    if (draft.strategyId !== strategyId) {
      setStrategyId(draft.strategyId)
    }
    if (draft.symbol !== symbol) {
      setSymbol(draft.symbol)
    }
    if (draft.timeframe !== timeframe) {
      setTimeframe(draft.timeframe)
    }
  }, [draft, strategies.length, strategyId, symbol, timeframe])

  useEffect(() => {
    if (!draft) return
    if (selectedStrategy?.id !== draft.strategyId) return
    setInputValues((prev) => ({ ...prev, ...draft.inputs }))
    clearDraft()
  }, [draft, selectedStrategy?.id, clearDraft])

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
    if (normalized === 'error') return 'text-[hsl(var(--tv-red))]'
    if (normalized === 'warn' || normalized === 'warning') return 'text-[hsl(var(--tv-amber))]'
    return 'text-[hsl(var(--tv-green))]'
  }

  const statusDotClass = (status: string) => {
    const normalized = status.toLowerCase()
    if (normalized === 'running') return 'bg-[hsl(var(--tv-green))]'
    if (normalized === 'starting') return 'bg-[hsl(var(--tv-amber))]'
    if (normalized === 'stopped') return 'bg-muted-foreground'
    if (normalized === 'error' || normalized === 'failed') return 'bg-[hsl(var(--tv-red))]'
    return 'bg-border'
  }

  const isBotRunning =
    selectedBot?.status === 'running' || selectedBot?.status === 'starting'
  const canManagePosition = Boolean(
    selectedBot && Math.abs(selectedBot.stats?.position_qty ?? 0) > 0
  )

  const handleSelectBot = (botId: string) => {
    setSelectedBotId(botId)
  }

  return (
    <aside className="h-full flex flex-col gap-4 overflow-y-auto p-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <div className="section-kicker">Deployment center</div>
          <h2 className="mt-1 text-2xl font-semibold text-foreground">Bots</h2>
          <div className="mt-2 text-sm text-muted-foreground">
            Create, start and supervise live strategy agents.
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span className="surface-chip">
            <strong>{bots.length}</strong> active configs
          </span>
          {isLoading && <span className="text-xs text-muted-foreground">Loading...</span>}
          <Button
            onClick={() => void loadData(true)}
            disabled={isLoading}
            variant="ghost"
            size="xs"
          >
            Refresh
          </Button>
        </div>
      </div>

      <Panel>
        <PanelHeader>
          <PanelTitle>Bot Settings</PanelTitle>
        </PanelHeader>
        <PanelContent className="space-y-3">
          <div>
            <label className="text-xs text-muted-foreground">Strategy</label>
            <Select
              value={strategyId ?? ''}
              onChange={(e) => setStrategyId(e.target.value)}
              className="mt-1 w-full px-2 py-1 text-sm"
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
            </Select>
          </div>
          <div className="flex gap-2">
            <div className="flex-1">
              <label className="text-xs text-muted-foreground">Symbol</label>
              <Select
                value={symbol}
                onChange={(e) => setSymbol(e.target.value)}
                className="mt-1 w-full px-2 py-1 text-sm"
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
              </Select>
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
              <NumericInput
                value={pollInterval}
                onChange={(value) => setPollInterval(Math.trunc(value))}
                min={1000}
                step={500}
                fallbackValue={DEFAULT_POLL_INTERVAL}
                stepperVisibility="always"
                align="right"
                className="mt-1 w-full"
              />
            </div>
            <div className="flex-1">
              <label className="text-xs text-muted-foreground">History</label>
              <NumericInput
                value={historyLimit}
                onChange={(value) => setHistoryLimit(Math.trunc(value))}
                min={100}
                step={50}
                fallbackValue={DEFAULT_HISTORY_LIMIT}
                stepperVisibility="always"
                align="right"
                className="mt-1 w-full"
              />
            </div>
          </div>
        </PanelContent>
      </Panel>

      {inputSchema.length > 0 && (
        <Panel>
          <PanelHeader>
            <PanelTitle>Strategy Inputs</PanelTitle>
          </PanelHeader>
          <PanelContent>
            <div className="max-h-[42vh] overflow-y-auto pr-2">
              <div className="grid grid-cols-[minmax(0,1fr)_minmax(120px,160px)] items-center gap-x-3 gap-y-2">
                {inputSchema.map((input) => {
                  const value = inputValues[input.id] ?? input.default_value
                  const label = input.title || input.id
                  const inputType = resolveInputParamType(input)
                  const selectOptions = getInputSelectOptions(inputType, input.options)
                  const timeframeOptions =
                    inputType === 'timeframe'
                      ? selectOptions.length > 0
                        ? selectOptions
                        : availableInputTimeframes
                      : selectOptions
                  const symbolOptions = input.options ?? []
                  const symbolListId = `bot-input-symbol-${input.id}`

                  if (inputType === 'bool' || inputType === 'boolean') {
                    return (
                      <div key={input.id} className="contents">
                        <div className="text-xs text-muted-foreground leading-5 truncate" title={label}>
                          {label}
                        </div>
                        <div className="flex justify-end">
                          <input
                            type="checkbox"
                            checked={Boolean(value)}
                            onChange={(e) => updateInputValue(input.id, e.target.checked)}
                          />
                        </div>
                      </div>
                    )
                  }

                  if (inputType === 'timeframe' && timeframeOptions.length > 0) {
                    return (
                      <div key={input.id} className="contents">
                        <div className="text-xs text-muted-foreground leading-5 truncate" title={label}>
                          {label}
                        </div>
                        <Select
                          value={String(value)}
                          onChange={(e) =>
                            updateInputValue(
                              input.id,
                              resolveTypedInputOptionValue(timeframeOptions, e.target.value)
                            )
                          }
                          className="w-full px-2 py-1 text-sm"
                        >
                          {timeframeOptions.map((opt) => (
                            <option key={String(opt)} value={String(opt)}>
                              {String(opt)}
                            </option>
                          ))}
                        </Select>
                      </div>
                    )
                  }

                  if (selectOptions.length > 0) {
                    return (
                      <div key={input.id} className="contents">
                        <div className="text-xs text-muted-foreground leading-5 truncate" title={label}>
                          {label}
                        </div>
                        <Select
                          value={String(value)}
                          onChange={(e) =>
                            updateInputValue(
                              input.id,
                              resolveTypedInputOptionValue(selectOptions, e.target.value)
                            )
                          }
                          className="w-full px-2 py-1 text-sm"
                        >
                          {selectOptions.map((opt) => (
                            <option key={String(opt)} value={String(opt)}>
                              {String(opt)}
                            </option>
                          ))}
                        </Select>
                      </div>
                    )
                  }

                  if (inputType === 'symbol') {
                    if (symbolOptions.length > 0) {
                      return (
                        <div key={input.id} className="contents">
                          <div className="text-xs text-muted-foreground leading-5 truncate" title={label}>
                            {label}
                          </div>
                          <Select
                            value={String(value)}
                            onChange={(e) =>
                              updateInputValue(
                                input.id,
                                resolveTypedInputOptionValue(symbolOptions, e.target.value)
                              )
                            }
                            className="w-full px-2 py-1 text-sm"
                          >
                            {symbolOptions.map((opt) => (
                              <option key={String(opt)} value={String(opt)}>
                                {String(opt)}
                              </option>
                            ))}
                          </Select>
                        </div>
                      )
                    }

                    return (
                      <div key={input.id} className="contents">
                        <div className="text-xs text-muted-foreground leading-5 truncate" title={label}>
                          {label}
                        </div>
                        <div>
                          <Input
                            type="text"
                            list={symbols.length > 0 ? symbolListId : undefined}
                            value={String(value ?? '')}
                            onChange={(e) => updateInputValue(input.id, e.target.value)}
                            size="sm"
                            className="font-mono"
                          />
                          {symbols.length > 0 ? (
                            <datalist id={symbolListId}>
                              {symbols.map((item) => (
                                <option key={item} value={item} />
                              ))}
                            </datalist>
                          ) : null}
                        </div>
                      </div>
                    )
                  }

                  if (inputType === 'color') {
                    return (
                      <div key={input.id} className="contents">
                        <div className="text-xs text-muted-foreground leading-5 truncate" title={label}>
                          {label}
                        </div>
                        <input
                          type="color"
                          value={colorValueToHex(value)}
                          onChange={(e) => updateInputValue(input.id, hexToColorValue(e.target.value))}
                          className="h-9 w-full rounded-xl border border-border/85 bg-[hsl(var(--surface-soft)/0.68)] px-2"
                        />
                      </div>
                    )
                  }

                  if (inputType === 'time') {
                    return (
                      <div key={input.id} className="contents">
                        <div className="text-xs text-muted-foreground leading-5 truncate" title={label}>
                          {label}
                        </div>
                        <Input
                          type="datetime-local"
                          value={timestampToLocalInputValue(value)}
                          onChange={(e) =>
                            updateInputValue(
                              input.id,
                              localInputValueToTimestamp(e.target.value, value)
                            )
                          }
                          size="sm"
                        />
                      </div>
                    )
                  }

                  if (inputType === 'session') {
                    return (
                      <div key={input.id} className="contents">
                        <div className="text-xs text-muted-foreground leading-5 truncate" title={label}>
                          {label}
                        </div>
                        <Input
                          type="text"
                          value={String(value ?? '')}
                          onChange={(e) => updateInputValue(input.id, e.target.value)}
                          placeholder="0930-1600"
                          size="sm"
                          className="font-mono"
                        />
                      </div>
                    )
                  }

                  if (inputType === 'text_area') {
                    return (
                      <div key={input.id} className="contents">
                        <div className="text-xs text-muted-foreground leading-5 truncate" title={label}>
                          {label}
                        </div>
                        <textarea
                          value={String(value ?? '')}
                          onChange={(e) => updateInputValue(input.id, e.target.value)}
                          className="min-h-[96px] w-full rounded-xl border border-border/85 bg-[hsl(var(--surface-soft)/0.68)] px-3 py-2 text-sm text-foreground outline-none transition-colors focus-visible:border-primary/40 focus-visible:ring-2 focus-visible:ring-primary/60 focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                        />
                      </div>
                    )
                  }

                  const numericValue = typeof value === 'number' ? value : Number(value)
                  const isNumeric = Number.isFinite(numericValue)

                  return (
                    <div key={input.id} className="contents">
                      <div className="text-xs text-muted-foreground leading-5 truncate" title={label}>
                        {label}
                      </div>
                      {isNumeric || inputType === 'price' ? (
                        <NumericInput
                          value={isNumeric ? numericValue : Number(input.default_value ?? 0)}
                          min={input.min}
                          max={input.max}
                          step={input.step ?? (inputType === 'price' ? 0.1 : 1)}
                          fallbackValue={typeof input.default_value === 'number' ? input.default_value : 0}
                          stepperVisibility="always"
                          align="right"
                          onChange={(nextValue) => updateInputValue(input.id, nextValue)}
                          className="w-full"
                        />
                      ) : (
                        <Input
                          type="text"
                          value={String(value ?? '')}
                          onChange={(e) => updateInputValue(input.id, e.target.value)}
                          size="sm"
                        />
                      )}
                    </div>
                  )
                })}
              </div>
            </div>
          </PanelContent>
        </Panel>
      )}

      {error && (
        <div
          className="text-xs text-[hsl(var(--tv-red))] bg-[hsl(var(--tv-red)/0.1)] border border-[hsl(var(--tv-red)/0.3)] rounded px-2 py-2"
          role="alert"
        >
          {error}
        </div>
      )}

      <Button
        onClick={handleCreate}
        disabled={isCreating || isLoading || !strategyId}
        variant="primary"
        size="md"
        className="w-full"
      >
        {isCreating ? 'Creating...' : 'Create Bot'}
      </Button>

      <Panel>
        <PanelHeader>
          <PanelTitle>Active Bots</PanelTitle>
        </PanelHeader>
        <PanelContent className="space-y-3">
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
              <Panel
                key={bot.id}
                className={isSelected ? 'ring-1 ring-primary/40' : ''}
              >
                <PanelContent
                  className={`flex cursor-pointer items-center justify-between gap-3 transition-colors ${
                    isSelected ? 'bg-primary/5' : 'hover:bg-[hsl(var(--surface-soft)/0.22)]'
                  }`}
                  onClick={() => handleSelectBot(bot.id)}
                >
                  <div>
                    <div className="text-sm font-medium">
                      {bot.symbol} - {bot.timeframe}
                    </div>
                    <div className="text-xs text-muted-foreground flex items-center gap-2">
                      <span className={`h-2 w-2 rounded-full ${statusDotClass(statusValue)}`} />
                      Status: {statusValue}
                    </div>
                    {stats && (
                      <div className="text-xs text-muted-foreground">
                        PnL: {formatNumber(netPnl)} - Pos: {formatNumber(stats.position_qty)} @{' '}
                        {formatNumber(stats.position_avg_price)}
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    {isSelected && (
                      <span className="surface-chip">
                        <strong>Selected</strong>
                      </span>
                    )}
                    <Button
                      onClick={(event) => {
                        event.stopPropagation()
                        void handleStart(bot.id)
                      }}
                      disabled={!canStart}
                      variant="outline"
                      size="xs"
                      className="border-[hsl(var(--tv-green)/0.4)] text-[hsl(var(--tv-green))] hover:bg-[hsl(var(--tv-green)/0.1)]"
                      title={canStart ? 'Start bot' : 'Bot already running'}
                    >
                      Start
                    </Button>
                    <Button
                      onClick={(event) => {
                        event.stopPropagation()
                        void handleStop(bot.id)
                      }}
                      disabled={!canStop}
                      variant="outline"
                      size="xs"
                      className="border-[hsl(var(--tv-red)/0.4)] text-[hsl(var(--tv-red))] hover:bg-[hsl(var(--tv-red)/0.1)]"
                      title={canStop ? 'Stop bot' : 'Bot not running'}
                    >
                      Stop
                    </Button>
                  </div>
                </PanelContent>
              </Panel>
            )
          })}
        </PanelContent>
      </Panel>

      {showDetails && selectedBot && (
        <Panel>
          <PanelHeader className="flex items-center justify-between gap-3">
            <div>
              <PanelTitle>
                Details: {selectedBot.symbol} - {selectedBot.timeframe}
              </PanelTitle>
              <div className="text-xs text-muted-foreground">Status: {selectedBot.status}</div>
            </div>
            <div className="flex items-center gap-2">
              <Button
                onClick={handleClosePosition}
                disabled={!canManagePosition || isClosingPosition}
                variant="outline"
                size="xs"
                className="border-[hsl(var(--tv-amber)/0.4)] text-[hsl(var(--tv-amber))] hover:bg-[hsl(var(--tv-amber)/0.1)]"
              >
                {isClosingPosition ? 'Closing...' : 'Close Position'}
              </Button>
              <Button
                onClick={() => selectedBotId && loadBotDetails(selectedBotId)}
                variant="ghost"
                size="xs"
              >
                Refresh
              </Button>
            </div>
          </PanelHeader>
          <PanelContent className="space-y-3">
            {isBotRunning && (
              <div className="text-xs text-muted-foreground">
                Actions apply live while the bot is running.
              </div>
            )}

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="space-y-1">
                <div className="text-muted-foreground">
                  Realized PnL: {formatNumber(selectedBot.stats?.realized_pnl)}
                </div>
                <div className="text-muted-foreground">
                  Unrealized PnL: {formatNumber(selectedBot.stats?.unrealized_pnl)}
                </div>
                <div className="text-muted-foreground">
                  Fees Paid: {formatNumber(selectedBot.stats?.fees_paid)}
                </div>
                <div className="text-muted-foreground">Trades: {selectedBot.stats?.trades ?? 0}</div>
              </div>
              <div className="space-y-1">
                <div className="text-muted-foreground">
                  Net PnL: {formatNumber(selectedBot.stats?.net_pnl)}
                </div>
                <div className="text-muted-foreground">
                  Position Qty: {formatNumber(selectedBot.stats?.position_qty)}
                </div>
                <div className="text-muted-foreground">
                  Avg Price: {formatNumber(selectedBot.stats?.position_avg_price)}
                </div>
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
                            <Button
                              onClick={() => order.order_id && handleCancelOrder(order.order_id)}
                              disabled={!canCancel || cancelingOrderId === order.order_id}
                              variant="secondary"
                              size="xs"
                            >
                              {cancelingOrderId === order.order_id ? '...' : 'Cancel'}
                            </Button>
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
          </PanelContent>
        </Panel>
      )}

    </aside>
  )
}
