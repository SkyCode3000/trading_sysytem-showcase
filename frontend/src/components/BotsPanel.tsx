import { Bot, MoreHorizontal, Play, Plus, Square } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent } from 'react'
import { shallow } from 'zustand/shallow'
import type { BotBuilderSeed } from './BotBuilderPanel'
import DeleteBotModal from './DeleteBotModal'
import type { BotResponse, BotStats } from '../lib/api'
import { api } from '../lib/api'
import { cn } from '../lib/cn'
import { loadStrategies } from '../lib/strategyCatalog'
import { useAppEventsStore } from '../store/appEventsStore'
import Button from './ui/Button'
import IconButton from './ui/IconButton'
import { PanelContent, PanelHeader, PanelTitle } from './ui/Panel'

type BotsPanelProps = {
  selectedBotId: string | null
  builderActive: boolean
  refreshToken?: number
  onSelectBot: (id: string | null) => void
  onOpenBuilder: () => void
  onDuplicateBot: (seed: BotBuilderSeed) => void
}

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

const STATUS_BADGE_CLASS: Record<string, string> = {
  running:
    'border-[hsl(var(--tv-green)/0.32)] bg-[hsl(var(--tv-green)/0.1)] text-[hsl(var(--tv-green))]',
  starting:
    'border-[hsl(var(--tv-amber)/0.32)] bg-[hsl(var(--tv-amber)/0.1)] text-[hsl(var(--tv-amber))]',
  stopped: 'border-border/80 bg-[hsl(var(--surface-soft)/0.42)] text-muted-foreground',
  error:
    'border-[hsl(var(--tv-red)/0.32)] bg-[hsl(var(--tv-red)/0.1)] text-[hsl(var(--tv-red))]',
  failed:
    'border-[hsl(var(--tv-red)/0.32)] bg-[hsl(var(--tv-red)/0.1)] text-[hsl(var(--tv-red))]',
}

const formatStatusLabel = (status?: string | null) => {
  const normalized = status?.toLowerCase()
  if (!normalized) return 'Unknown'
  if (normalized === 'running') return 'Running'
  if (normalized === 'starting') return 'Starting'
  if (normalized === 'stopped') return 'Stopped'
  if (normalized === 'error') return 'Error'
  if (normalized === 'failed') return 'Failed'
  return status ?? 'Unknown'
}

const formatSignedNumber = (value?: number | null, digits = 2, suffix = '') => {
  if (value == null || !Number.isFinite(value)) return '--'
  const formatted = Math.abs(value).toLocaleString(undefined, {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })
  const sign = value > 0 ? '+' : value < 0 ? '-' : ''
  return `${sign}${formatted}${suffix}`
}

const formatNumber = (value?: number | null, digits = 2) => {
  if (value == null || !Number.isFinite(value)) return '--'
  return value.toLocaleString(undefined, {
    minimumFractionDigits: 0,
    maximumFractionDigits: digits,
  })
}

const formatCompact = (value?: number | null) => {
  if (value == null || !Number.isFinite(value)) return '--'
  return Intl.NumberFormat(undefined, {
    notation: 'compact',
    maximumFractionDigits: 1,
  }).format(value)
}

const formatRelativeTime = (timestamp?: number | null) => {
  if (!timestamp || !Number.isFinite(timestamp)) return '--'
  const diffMs = Date.now() - timestamp
  if (diffMs < 30_000) return 'now'
  if (diffMs < 3_600_000) return `${Math.max(1, Math.round(diffMs / 60_000))}m ago`
  if (diffMs < 86_400_000) return `${Math.max(1, Math.round(diffMs / 3_600_000))}h ago`
  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(timestamp))
}

const buildPositionLabel = (stats?: BotStats | null) => {
  const qty = stats?.position_qty ?? 0
  if (!Number.isFinite(qty) || Math.abs(qty) < 1e-9) return 'Flat'
  const side = qty > 0 ? 'Long' : 'Short'
  const size = formatNumber(Math.abs(qty), 4)
  const avgPrice = formatNumber(stats?.position_avg_price ?? null, 4)
  return `${side} ${size} @ ${avgPrice}`
}

const extractBotSeed = (bot: BotResponse): BotBuilderSeed => {
  const config = bot.config && typeof bot.config === 'object' ? bot.config : {}
  const configRecord = config as Record<string, unknown>
  const inputs =
    configRecord.inputs && typeof configRecord.inputs === 'object'
      ? (configRecord.inputs as Record<string, unknown>)
      : {}
  const historyLimit =
    typeof configRecord.history_limit === 'number' && Number.isFinite(configRecord.history_limit)
      ? configRecord.history_limit
      : undefined

  return {
    strategyId: bot.strategy_id ?? null,
    symbol: bot.symbol,
    timeframe: bot.timeframe,
    inputs,
    historyLimit,
  }
}

function InlineStat({
  label,
  value,
  tone,
}: {
  label: string
  value: string
  tone?: 'positive' | 'negative'
}) {
  return (
    <div className="min-w-0">
      <div className="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
        {label}
      </div>
      <div
        className={cn(
          'mt-1 truncate text-[13px] font-semibold text-foreground',
          tone === 'positive' && 'text-[hsl(var(--tv-green))]',
          tone === 'negative' && 'text-[hsl(var(--tv-red))]',
        )}
      >
        {value}
      </div>
    </div>
  )
}

function SummaryTile({
  label,
  value,
  tone,
}: {
  label: string
  value: string
  tone?: 'positive' | 'negative'
}) {
  return (
    <div className="rounded-[14px] border border-border/70 bg-[hsl(var(--surface-soft)/0.2)] px-3 py-3">
      <div className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">{label}</div>
      <div
        className={cn(
          'mt-2 text-sm font-semibold text-foreground',
          tone === 'positive' && 'text-[hsl(var(--tv-green))]',
          tone === 'negative' && 'text-[hsl(var(--tv-red))]',
        )}
      >
        {value}
      </div>
    </div>
  )
}

export default function BotsPanel({
  selectedBotId,
  builderActive,
  refreshToken = 0,
  onSelectBot,
  onOpenBuilder,
  onDuplicateBot,
}: BotsPanelProps) {
  const { lastBotUpdate } = useAppEventsStore(
    (state) => ({ lastBotUpdate: state.lastBotUpdate }),
    shallow,
  )

  const [bots, setBots] = useState<BotResponse[]>([])
  const [strategyNames, setStrategyNames] = useState<Record<string, string>>({})
  const [isLoading, setIsLoading] = useState(true)
  const [isMutatingBotId, setIsMutatingBotId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [menuBotId, setMenuBotId] = useState<string | null>(null)
  const [deleteCandidate, setDeleteCandidate] = useState<BotResponse | null>(null)
  const [isDeleting, setIsDeleting] = useState(false)
  const menuRef = useRef<HTMLDivElement | null>(null)

  const loadBots = useCallback(
    async (force = false) => {
      setIsLoading(true)
      try {
        const [botList, strategyList] = await Promise.all([
          api.listBots(),
          loadStrategies({ maxAgeMs: 60_000, force }).catch(() => []),
        ])

        setBots(botList)
        setStrategyNames(Object.fromEntries(strategyList.map((strategy) => [strategy.id, strategy.name])))
        setError(null)

        if (selectedBotId && !botList.some((bot) => bot.id === selectedBotId)) {
          onSelectBot(null)
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load bots')
      } finally {
        setIsLoading(false)
      }
    },
    [onSelectBot, selectedBotId],
  )

  useEffect(() => {
    void loadBots(refreshToken > 0)
  }, [loadBots, refreshToken])

  useEffect(() => {
    if (!menuBotId) return undefined

    const handlePointerDown = (event: MouseEvent) => {
      if (menuRef.current?.contains(event.target as Node)) return
      setMenuBotId(null)
    }

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuBotId(null)
    }

    document.addEventListener('mousedown', handlePointerDown)
    document.addEventListener('keydown', handleEscape)
    return () => {
      document.removeEventListener('mousedown', handlePointerDown)
      document.removeEventListener('keydown', handleEscape)
    }
  }, [menuBotId])

  useEffect(() => {
    if (!lastBotUpdate) return
    setBots((previous) =>
      previous.map((bot) =>
        bot.id === lastBotUpdate.bot_id
          ? {
              ...bot,
              status: lastBotUpdate.status,
              stats: (isBotStats(lastBotUpdate.stats) ? lastBotUpdate.stats : bot.stats) ?? bot.stats,
              updated_at: lastBotUpdate.updated_at,
            }
          : bot,
      ),
    )
  }, [lastBotUpdate])

  const handleRunAction = async (
    event: ReactMouseEvent<HTMLButtonElement>,
    bot: BotResponse,
    action: 'start' | 'stop',
  ) => {
    event.stopPropagation()
    setIsMutatingBotId(bot.id)
    setError(null)
    try {
      if (action === 'start') {
        await api.startBot(bot.id)
      } else {
        await api.stopBot(bot.id)
      }
      await loadBots(true)
    } catch (err) {
      setError(err instanceof Error ? err.message : `Failed to ${action} bot`)
    } finally {
      setIsMutatingBotId(null)
    }
  }

  const handleDelete = async () => {
    if (!deleteCandidate) return
    setIsDeleting(true)
    setError(null)
    try {
      await api.deleteBot(deleteCandidate.id)
      if (selectedBotId === deleteCandidate.id) {
        onSelectBot(null)
      }
      setDeleteCandidate(null)
      setMenuBotId(null)
      await loadBots(true)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete bot')
    } finally {
      setIsDeleting(false)
    }
  }

  const aggregate = useMemo(() => {
    const running = bots.filter((bot) => {
      const status = (bot.status ?? '').toLowerCase()
      return status === 'running' || status === 'starting'
    }).length
    const withPosition = bots.filter((bot) => Math.abs(bot.stats?.position_qty ?? 0) > 1e-9).length
    const netPnl = bots.reduce((sum, bot) => sum + (bot.stats?.net_pnl ?? 0), 0)
    return { running, withPosition, netPnl }
  }, [bots])

  return (
    <>
      <div className="flex h-full min-h-0 flex-col">
        <PanelHeader className="px-4 py-3">
          <div className="min-w-0">
            <div className="flex min-w-0 items-center gap-3">
              <Bot size={16} className="text-muted-foreground" />
              <PanelTitle>Bots</PanelTitle>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
              <span className="rounded-full border border-border/70 bg-[hsl(var(--surface-soft)/0.3)] px-2 py-1">
                {bots.length} total
              </span>
              <span className="rounded-full border border-border/70 bg-[hsl(var(--surface-soft)/0.3)] px-2 py-1">
                {aggregate.running} live
              </span>
              <span className="rounded-full border border-border/70 bg-[hsl(var(--surface-soft)/0.3)] px-2 py-1">
                {aggregate.withPosition} in position
              </span>
            </div>
          </div>
          <Button
            variant={builderActive ? 'primary' : 'secondary'}
            size="sm"
            onClick={onOpenBuilder}
            className="rounded-full whitespace-nowrap"
          >
            <Plus size={14} />
            New
          </Button>
        </PanelHeader>

        {bots.length > 0 ? (
          <div className="border-b border-border/60 px-4 py-3">
            <div className="grid grid-cols-3 gap-2">
              <SummaryTile label="Live" value={formatCompact(aggregate.running)} />
              <SummaryTile label="Net PnL" value={formatSignedNumber(aggregate.netPnl, 2)} tone={aggregate.netPnl > 0 ? 'positive' : aggregate.netPnl < 0 ? 'negative' : undefined} />
              <SummaryTile label="In Position" value={formatCompact(aggregate.withPosition)} />
            </div>
          </div>
        ) : null}

        {error ? (
          <div className="border-b border-[hsl(var(--tv-red)/0.24)] bg-[hsl(var(--tv-red)/0.1)] px-4 py-3 text-xs text-[hsl(var(--tv-red))]">
            {error}
          </div>
        ) : null}

        <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
          {isLoading && bots.length === 0 ? (
            <PanelContent className="px-0 py-6 text-sm text-muted-foreground">Loading bots...</PanelContent>
          ) : bots.length === 0 ? (
            <div className="flex h-full min-h-[280px] flex-col items-center justify-center rounded-[20px] border border-dashed border-border/70 bg-[hsl(var(--surface-soft)/0.16)] px-6 text-center">
              <div className="text-base font-semibold text-foreground">No bots yet</div>
              <div className="mt-2 max-w-xs text-sm text-muted-foreground">
                Open the builder on the right and wire a strategy, market and warmup context for live execution.
              </div>
              <Button className="mt-4 rounded-full" onClick={onOpenBuilder}>
                <Plus size={14} />
                Create Bot
              </Button>
            </div>
          ) : (
            <div className="space-y-3 pt-3">
              {bots.map((bot) => {
                const status = (bot.status ?? 'unknown').toLowerCase()
                const isSelected = selectedBotId === bot.id && !builderActive
                const isRunning = status === 'running' || status === 'starting'
                const statusClass = STATUS_BADGE_CLASS[status] ?? STATUS_BADGE_CLASS.stopped
                const strategyName = bot.strategy_id ? strategyNames[bot.strategy_id] ?? 'Saved strategy' : 'Detached bot'
                const stats = bot.stats
                const netPnl = stats?.net_pnl ?? null
                const unrealizedPnl = stats?.unrealized_pnl ?? null
                const realizedPnl = stats?.realized_pnl ?? null
                const feesPaid = stats?.fees_paid ?? null
                const lastPrice = stats?.last_price ?? null
                const orders = stats?.orders ?? 0
                const trades = stats?.trades ?? 0
                const updatedAt = stats?.last_update ?? bot.updated_at
                const metaTone = netPnl != null && netPnl > 0 ? 'positive' : netPnl != null && netPnl < 0 ? 'negative' : undefined

                return (
                  <div
                    key={bot.id}
                    className={cn(
                      'relative overflow-visible rounded-[20px] border transition-all',
                      isSelected
                        ? 'border-[hsl(var(--primary)/0.26)] bg-[hsl(var(--surface-soft)/0.26)] shadow-[0_12px_28px_hsl(var(--shadow)/0.18)]'
                        : 'border-border/70 bg-[hsl(var(--surface-soft)/0.16)] hover:border-[hsl(var(--primary)/0.16)] hover:bg-[hsl(var(--surface-soft)/0.22)]',
                    )}
                  >
                    <div
                      className="cursor-pointer px-4 py-4"
                      onClick={() => {
                        setMenuBotId(null)
                        onSelectBot(bot.id)
                      }}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <div className="font-mono text-[15px] font-semibold text-foreground">{bot.symbol}</div>
                            <span className="rounded-full border border-border/75 bg-[hsl(var(--surface-soft)/0.45)] px-2 py-1 text-[11px] text-muted-foreground">
                              {bot.timeframe}
                            </span>
                            <span
                              className={cn(
                                'rounded-full border px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.14em]',
                                statusClass,
                              )}
                            >
                              {formatStatusLabel(bot.status)}
                            </span>
                          </div>
                          <div className="mt-2 truncate text-sm text-foreground/88">{strategyName}</div>
                        </div>

                        <div className="flex items-start gap-2">
                          <div className="hidden text-right text-[11px] text-muted-foreground md:block">
                            <div>Updated</div>
                            <div className="mt-1 text-foreground/80">{formatRelativeTime(updatedAt)}</div>
                          </div>

                          <Button
                            size="xs"
                            variant={isRunning ? 'outline' : 'secondary'}
                            className={cn(
                              'rounded-full px-3',
                              isRunning
                                ? 'border-[hsl(var(--tv-red)/0.3)] text-[hsl(var(--tv-red))]'
                                : 'border-[hsl(var(--tv-green)/0.28)] text-[hsl(var(--tv-green))]',
                            )}
                            disabled={isMutatingBotId === bot.id}
                            onClick={(event) => handleRunAction(event, bot, isRunning ? 'stop' : 'start')}
                          >
                            {isRunning ? <Square size={12} /> : <Play size={12} />}
                            {isMutatingBotId === bot.id ? '...' : isRunning ? 'Stop' : 'Start'}
                          </Button>

                          <div className="relative" ref={menuBotId === bot.id ? menuRef : null}>
                            <IconButton
                              icon={<MoreHorizontal size={15} />}
                              className="h-8 w-8 rounded-full"
                              aria-label={`Bot actions for ${bot.symbol}`}
                              onClick={(event) => {
                                event.stopPropagation()
                                setMenuBotId((current) => (current === bot.id ? null : bot.id))
                              }}
                            />
                            {menuBotId === bot.id ? (
                              <div className="absolute right-0 top-10 z-20 min-w-[170px] rounded-[14px] border border-border/80 bg-[hsl(var(--surface)/0.98)] p-1.5 shadow-[0_18px_36px_hsl(var(--shadow)/0.32)] backdrop-blur-xl">
                                <button
                                  type="button"
                                  className="flex w-full items-center rounded-[10px] px-3 py-2 text-left text-sm text-foreground transition hover:bg-[hsl(var(--surface-soft)/0.7)]"
                                  onClick={(event) => {
                                    event.stopPropagation()
                                    onDuplicateBot(extractBotSeed(bot))
                                    setMenuBotId(null)
                                  }}
                                >
                                  New from setup
                                </button>
                                <button
                                  type="button"
                                  className="flex w-full items-center rounded-[10px] px-3 py-2 text-left text-sm text-[hsl(var(--tv-red))] transition hover:bg-[hsl(var(--tv-red)/0.12)]"
                                  onClick={(event) => {
                                    event.stopPropagation()
                                    setDeleteCandidate(bot)
                                    setMenuBotId(null)
                                  }}
                                >
                                  Delete bot
                                </button>
                              </div>
                            ) : null}
                          </div>
                        </div>
                      </div>

                      <div className="mt-4 grid grid-cols-2 gap-3">
                        <InlineStat label="Net PnL" value={formatSignedNumber(netPnl, 2)} tone={metaTone} />
                        <InlineStat
                          label="Unrealized"
                          value={formatSignedNumber(unrealizedPnl, 2)}
                          tone={
                            unrealizedPnl != null && unrealizedPnl > 0
                              ? 'positive'
                              : unrealizedPnl != null && unrealizedPnl < 0
                                ? 'negative'
                                : undefined
                          }
                        />
                        <InlineStat label="Position" value={buildPositionLabel(stats)} />
                        <InlineStat label="Last" value={formatNumber(lastPrice, 4)} />
                      </div>

                      <div className="mt-3 border-t border-border/60 pt-3 text-[11px] text-muted-foreground">
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                          <span>Realized {formatSignedNumber(realizedPnl, 2)}</span>
                          <span>Fees {formatNumber(feesPaid, 2)}</span>
                          <span>Orders {formatCompact(orders)}</span>
                          <span>Trades {formatCompact(trades)}</span>
                          <span className="md:hidden">Updated {formatRelativeTime(updatedAt)}</span>
                        </div>
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </div>

      <DeleteBotModal
        bot={deleteCandidate}
        isDeleting={isDeleting}
        onClose={() => setDeleteCandidate(null)}
        onDelete={handleDelete}
      />
    </>
  )
}
