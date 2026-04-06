import { Trash2 } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { shallow } from 'zustand/shallow'
import type { BotResponse, BotStats, InputSchemaItem, StrategyResponse } from '../lib/api'
import { api } from '../lib/api'
import { loadSymbols, loadTimeframes, peekCachedTimeframes } from '../lib/marketMetadata'
import { loadStrategies, peekCachedStrategies } from '../lib/strategyCatalog'
import { useAppEventsStore } from '../store/appEventsStore'
import { useBotDraftStore } from '../store/botDraftStore'
import { useBotWorkspaceStore } from '../store/botWorkspaceStore'
import CreateBotModal from './CreateBotModal'
import DeleteBotModal from './DeleteBotModal'
import Button from './ui/Button'
import { Panel, PanelContent, PanelHeader, PanelTitle } from './ui/Panel'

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
  const [strategies, setStrategies] = useState<StrategyResponse[]>(() => peekCachedStrategies() ?? [])
  const [symbols, setSymbols] = useState<string[]>([])
  const [availableInputTimeframes, setAvailableInputTimeframes] = useState<string[]>(
    () => peekCachedTimeframes() ?? []
  )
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
  const [isDeleting, setIsDeleting] = useState(false)
  const [isLoadingInputs, setIsLoadingInputs] = useState(false)
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false)
  const [deleteCandidate, setDeleteCandidate] = useState<BotResponse | null>(null)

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

  const strategyNamesById = useMemo(
    () => new Map(strategies.map((strategy) => [strategy.id, strategy.name])),
    [strategies]
  )

  const refreshBots = useCallback(async () => {
    const botsRes = await api.listBots()
    setBots(botsRes)
  }, [])

  const loadData = useCallback(
    async (force = false) => {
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
    },
    []
  )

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
      setIsLoadingInputs(true)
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
      } finally {
        setIsLoadingInputs(false)
      }
    }
    void loadInputs()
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
    setIsCreateModalOpen(true)
  }, [draft, strategies.length, strategyId, symbol, timeframe])

  useEffect(() => {
    if (!draft) return
    if (selectedStrategy?.id !== draft.strategyId) return
    setInputValues((prev) => ({ ...prev, ...draft.inputs }))
    clearDraft()
  }, [draft, selectedStrategy?.id, clearDraft])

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
      setIsCreateModalOpen(false)
      setSelectedBotId(newBot.id)
      await loadData(true)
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

  const handleDelete = async () => {
    if (!deleteCandidate) return
    setIsDeleting(true)
    setError(null)
    try {
      await api.deleteBot(deleteCandidate.id)
      if (selectedBotId === deleteCandidate.id) {
        setSelectedBotId(null)
      }
      setDeleteCandidate(null)
      await loadData(true)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete bot')
    } finally {
      setIsDeleting(false)
    }
  }

  const formatNumber = (value?: number | null, fractionDigits = 2) => {
    if (value === null || value === undefined || !Number.isFinite(value)) {
      return 'n/a'
    }
    return value.toFixed(fractionDigits)
  }

  const statusDotClass = (status: string) => {
    const normalized = status.toLowerCase()
    if (normalized === 'running') return 'bg-[hsl(var(--tv-green))]'
    if (normalized === 'starting') return 'bg-[hsl(var(--tv-amber))]'
    if (normalized === 'stopped') return 'bg-muted-foreground'
    if (normalized === 'error' || normalized === 'failed') return 'bg-[hsl(var(--tv-red))]'
    return 'bg-border'
  }

  return (
    <aside className="flex h-full min-h-0 flex-col gap-4">
      {error ? (
        <div
          className="rounded border border-[hsl(var(--tv-red)/0.3)] bg-[hsl(var(--tv-red)/0.1)] px-3 py-2 text-xs text-[hsl(var(--tv-red))]"
          role="alert"
        >
          {error}
        </div>
      ) : null}

      <Panel className="flex min-h-0 flex-1 flex-col">
        <PanelHeader>
          <div className="flex min-w-0 items-center gap-3">
            <PanelTitle>Bots</PanelTitle>
            <span className="surface-chip">
              <strong>{bots.length}</strong> total
            </span>
          </div>
          <div className="flex items-center gap-2">
            <Button
              onClick={() => {
                setError(null)
                setIsCreateModalOpen(true)
              }}
              variant="primary"
              size="sm"
            >
              New Bot
            </Button>
            <Button
              onClick={() => void loadData(true)}
              disabled={isLoading}
              variant="ghost"
              size="xs"
            >
              Refresh
            </Button>
          </div>
        </PanelHeader>

        <PanelContent className="min-h-0 flex-1 overflow-y-auto space-y-3">
          {bots.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-border/70 bg-[hsl(var(--surface-soft)/0.24)] px-4 py-6 text-center text-sm text-muted-foreground">
              No bots yet.
            </div>
          ) : (
            bots.map((bot) => {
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
              const strategyLabel = bot.strategy_id
                ? strategyNamesById.get(bot.strategy_id) ?? bot.strategy_id
                : 'Manual'

              return (
                <Panel key={bot.id} className={isSelected ? 'ring-1 ring-primary/40' : ''}>
                  <PanelContent
                    className={`flex cursor-pointer items-center justify-between gap-3 transition-colors ${
                      isSelected ? 'bg-primary/5' : 'hover:bg-[hsl(var(--surface-soft)/0.22)]'
                    }`}
                    onClick={() => setSelectedBotId(bot.id)}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex min-w-0 items-center gap-2">
                        <div className="truncate text-sm font-semibold text-foreground">
                          {bot.symbol}
                        </div>
                        <div className="shrink-0 text-xs text-muted-foreground">{bot.timeframe}</div>
                      </div>
                      <div className="mt-1 truncate text-xs text-muted-foreground">
                        {strategyLabel}
                      </div>
                      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                        <span className="inline-flex items-center gap-2">
                          <span className={`h-2 w-2 rounded-full ${statusDotClass(statusValue)}`} />
                          {statusValue}
                        </span>
                        {stats ? (
                          <>
                            <span>PnL {formatNumber(netPnl)}</span>
                            <span>Pos {formatNumber(stats.position_qty, 4)}</span>
                          </>
                        ) : null}
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      <Button
                        onClick={(event) => {
                          event.stopPropagation()
                          void handleStart(bot.id)
                        }}
                        disabled={!canStart}
                        variant="outline"
                        size="xs"
                        className="border-[hsl(var(--tv-green)/0.4)] text-[hsl(var(--tv-green))] hover:bg-[hsl(var(--tv-green)/0.1)]"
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
                      >
                        Stop
                      </Button>
                      <Button
                        onClick={(event) => {
                          event.stopPropagation()
                          setDeleteCandidate(bot)
                        }}
                        variant="ghost"
                        size="xs"
                        className="px-2 text-[hsl(var(--tv-red))] hover:bg-[hsl(var(--tv-red)/0.08)] hover:text-[hsl(var(--tv-red))]"
                        title="Delete bot"
                      >
                        <Trash2 size={14} />
                      </Button>
                    </div>
                  </PanelContent>
                </Panel>
              )
            })
          )}
        </PanelContent>
      </Panel>

      <CreateBotModal
        open={isCreateModalOpen}
        onClose={() => setIsCreateModalOpen(false)}
        onCreate={handleCreate}
        isCreating={isCreating}
        isLoadingInputs={isLoadingInputs}
        error={error}
        strategies={strategies}
        strategyId={strategyId}
        setStrategyId={setStrategyId}
        symbols={symbols}
        symbol={symbol}
        setSymbol={setSymbol}
        timeframe={timeframe}
        setTimeframe={setTimeframe}
        pollInterval={pollInterval}
        setPollInterval={setPollInterval}
        historyLimit={historyLimit}
        setHistoryLimit={setHistoryLimit}
        inputSchema={inputSchema}
        inputValues={inputValues}
        updateInputValue={updateInputValue}
        availableInputTimeframes={availableInputTimeframes}
      />

      <DeleteBotModal
        bot={deleteCandidate}
        isDeleting={isDeleting}
        onClose={() => setDeleteCandidate(null)}
        onDelete={() => void handleDelete()}
      />
    </aside>
  )
}
