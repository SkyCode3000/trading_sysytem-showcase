import { Bot, MoreHorizontal, Play, Plus, Square } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent } from 'react'
import { shallow } from 'zustand/shallow'
import type { BotBuilderSeed } from './BotBuilderPanel'
import { InlineStat, SummaryTile } from './botsPanel/BotsPanelStats'
import {
  STATUS_BADGE_CLASS,
  buildPositionLabel,
  extractBotSeed,
  formatCompact,
  formatNumber,
  formatRelativeTime,
  formatSignedNumber,
  formatStatusLabel,
  isBotStats,
} from './botsPanel/botsPanelModel'
import DeleteBotModal from './DeleteBotModal'
import type { BotResponse } from '../lib/api'
import { api } from '../lib/api'
import { cn } from '../lib/cn'
import { loadScriptsByIds } from '../lib/scriptCatalog'
import { useAppEventsStore } from '../store/appEventsStore'
import Button from './ui/Button'
import IconButton from './ui/IconButton'
import { PanelContent, PanelHeader, PanelTitle } from './ui/Panel'

type BotsPanelProps = {
  scriptId?: string | null
  selectedBotId: string | null
  builderActive: boolean
  refreshToken?: number
  onSelectBot: (id: string | null) => void
  onOpenBuilder: () => void
  onDuplicateBot: (seed: BotBuilderSeed) => void
}

export default function BotsPanel({
  scriptId,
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
  const [scriptNames, setScriptNames] = useState<Record<string, string>>({})
  const [isLoading, setIsLoading] = useState(true)
  const [isMutatingBotId, setIsMutatingBotId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [menuBotId, setMenuBotId] = useState<string | null>(null)
  const [deleteCandidate, setDeleteCandidate] = useState<BotResponse | null>(null)
  const [isDeleting, setIsDeleting] = useState(false)
  const menuRef = useRef<HTMLDivElement | null>(null)

  const loadBots = useCallback(
    async () => {
      setIsLoading(true)
      try {
        const botList = await api.listBots()
        const scopedBots = scriptId
          ? botList.filter((bot) => bot.script_id === scriptId)
          : botList
        const scriptIds = scopedBots
          .map((bot) => bot.script_id)
          .filter((scriptId): scriptId is string => Boolean(scriptId))
        const scriptList = await loadScriptsByIds(scriptIds).catch(() => [])

        setBots(scopedBots)
        setScriptNames(Object.fromEntries(scriptList.map((script) => [script.id, script.name])))
        setError(null)

        if (selectedBotId && !scopedBots.some((bot) => bot.id === selectedBotId)) {
          onSelectBot(null)
        } else if (!builderActive && !selectedBotId && scopedBots.length === 1) {
          onSelectBot(scopedBots[0].id)
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load bots')
      } finally {
        setIsLoading(false)
      }
    },
    [builderActive, onSelectBot, scriptId, selectedBotId],
  )

  useEffect(() => {
    void loadBots()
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
      await loadBots()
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
      await loadBots()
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
              <PanelTitle>{scriptId ? 'Strategy Bots' : 'Bots'}</PanelTitle>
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
            <div className="flex h-full min-h-[280px] flex-col items-center justify-center rounded-lg border border-dashed border-border/70 bg-[hsl(var(--surface-soft)/0.12)] px-6 text-center">
              <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.24)] text-[hsl(var(--primary)/0.92)]">
                <Bot size={18} />
              </div>
              <div className="text-base font-semibold text-foreground">No bots yet</div>
              <div className="mt-2 max-w-xs text-sm text-muted-foreground">
                Create a bot from a tested script, then monitor chart, orders, fills and logs from this workspace.
              </div>
              <Button className="mt-4 rounded-lg" onClick={onOpenBuilder}>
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
                const scriptName = bot.script_id ? scriptNames[bot.script_id] ?? 'Saved script' : 'Detached bot'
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
                      'relative overflow-visible rounded-lg border transition-all',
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
                          <div className="mt-2 truncate text-sm text-foreground/88">{scriptName}</div>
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
