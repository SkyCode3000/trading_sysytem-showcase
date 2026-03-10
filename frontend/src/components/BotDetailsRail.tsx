import { useCallback, useEffect, useMemo, useState } from 'react'
import { shallow } from 'zustand/shallow'
import {
  api,
  BotFillRecord,
  BotLogRecord,
  BotOrderRecord,
  BotResponse,
  BotStats,
} from '../lib/api'
import { useAppEventsStore } from '../store/appEventsStore'
import { useBotWorkspaceStore } from '../store/botWorkspaceStore'
import Button from './ui/Button'
import { Panel, PanelContent, PanelHeader, PanelTitle } from './ui/Panel'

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

export default function BotDetailsRail() {
  const { selectedBotId } = useBotWorkspaceStore(
    (state) => ({ selectedBotId: state.selectedBotId }),
    shallow
  )
  const { lastBotUpdate } = useAppEventsStore(
    (state) => ({ lastBotUpdate: state.lastBotUpdate }),
    shallow
  )

  const [bots, setBots] = useState<BotResponse[]>([])
  const [botOrders, setBotOrders] = useState<BotOrderRecord[]>([])
  const [botFills, setBotFills] = useState<BotFillRecord[]>([])
  const [botLogs, setBotLogs] = useState<BotLogRecord[]>([])
  const [isLoading, setIsLoading] = useState(false)
  const [cancelingOrderId, setCancelingOrderId] = useState<string | null>(null)
  const [isClosingPosition, setIsClosingPosition] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [activeTab, setActiveTab] = useState<'overview' | 'orders' | 'fills' | 'logs'>('overview')

  const refreshBots = useCallback(async () => {
    const list = await api.listBots()
    setBots(list)
  }, [])

  const loadDetails = useCallback(async (botId: string) => {
    setIsLoading(true)
    setError(null)
    try {
      const [list, orders, fills, logs] = await Promise.all([
        api.listBots(),
        api.listBotOrders(botId),
        api.listBotFills(botId),
        api.listBotLogs(botId),
      ])
      setBots(list)
      setBotOrders(orders)
      setBotFills(fills)
      setBotLogs(logs)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load bot details')
    } finally {
      setIsLoading(false)
    }
  }, [])

  useEffect(() => {
    if (!selectedBotId) {
      setBots([])
      setBotOrders([])
      setBotFills([])
      setBotLogs([])
      return
    }
    setActiveTab('overview')
    loadDetails(selectedBotId)
  }, [selectedBotId, loadDetails])

  useEffect(() => {
    if (!lastBotUpdate || !selectedBotId || lastBotUpdate.bot_id !== selectedBotId) return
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
  }, [lastBotUpdate, selectedBotId])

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

  const formatLogTime = (timestamp: number) => new Date(timestamp).toLocaleTimeString()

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

  const handleStart = async () => {
    if (!selectedBotId) return
    setError(null)
    try {
      await api.startBot(selectedBotId)
      await loadDetails(selectedBotId)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to start bot')
    }
  }

  const handleStop = async () => {
    if (!selectedBotId) return
    setError(null)
    try {
      await api.stopBot(selectedBotId)
      await loadDetails(selectedBotId)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to stop bot')
    }
  }

  const handleClosePosition = async () => {
    if (!selectedBotId) return
    setIsClosingPosition(true)
    setError(null)
    try {
      await api.closeBotPosition(selectedBotId)
      await loadDetails(selectedBotId)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to close position')
    } finally {
      setIsClosingPosition(false)
    }
  }

  const handleCancelOrder = async (orderId: string) => {
    if (!selectedBotId) return
    setCancelingOrderId(orderId)
    setError(null)
    try {
      await api.cancelBotOrder(selectedBotId, orderId)
      await loadDetails(selectedBotId)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to cancel order')
    } finally {
      setCancelingOrderId(null)
    }
  }

  if (!selectedBotId || !selectedBot) {
    return (
      <div className="shell-panel-soft flex h-full flex-col overflow-hidden rounded-[28px] p-5">
        <div className="section-kicker">Bot detail</div>
        <h3 className="mt-1 text-xl font-semibold text-foreground">No bot selected</h3>
        <div className="mt-3 text-sm text-muted-foreground">
          Select a bot from the left panel to inspect its state, recent orders, fills and logs.
        </div>
      </div>
    )
  }

  const statusNormalized = (selectedBot.status ?? 'unknown').toLowerCase()
  const canStart = !['running', 'starting'].includes(statusNormalized)
  const canStop = ['running', 'starting'].includes(statusNormalized)

  return (
    <div className="shell-panel-soft flex h-full flex-col overflow-hidden rounded-[28px]">
      <div className="border-b border-border/70 px-5 py-4">
        <div className="section-kicker">Bot detail</div>
        <div className="mt-1 flex items-start justify-between gap-3">
          <div>
            <h3 className="text-xl font-semibold text-foreground">
              {selectedBot.symbol} {selectedBot.timeframe}
            </h3>
            <div className="mt-2 flex items-center gap-2 text-xs text-muted-foreground">
              <span className={`h-2 w-2 rounded-full ${statusDotClass(selectedBot.status ?? 'unknown')}`} />
              <span>Status: {selectedBot.status}</span>
            </div>
          </div>
          <Button onClick={refreshBots} variant="ghost" size="xs">
            Refresh
          </Button>
        </div>
        <div className="mt-4 flex items-center gap-1 rounded-2xl border border-border/80 bg-[hsl(var(--surface-soft)/0.7)] p-1">
          {[
            { id: 'overview', label: 'Overview' },
            { id: 'orders', label: 'Orders' },
            { id: 'fills', label: 'Fills' },
            { id: 'logs', label: 'Logs' },
          ].map((tab) => {
            const isActive = activeTab === tab.id
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id as typeof activeTab)}
                className={`rounded-xl px-3 py-2 text-xs font-medium transition-all ${
                  isActive
                    ? 'bg-[linear-gradient(135deg,hsl(var(--primary)),hsl(var(--tv-blue)))] text-primary-foreground'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {tab.label}
              </button>
            )
          })}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-5 space-y-4">
        {error && (
          <div className="rounded-2xl border border-[hsl(var(--tv-red)/0.3)] bg-[hsl(var(--tv-red)/0.1)] px-3 py-3 text-xs text-[hsl(var(--tv-red))]">
            {error}
          </div>
        )}

        {activeTab === 'overview' && (
          <>
            <Panel>
              <PanelHeader>
                <PanelTitle>Controls</PanelTitle>
              </PanelHeader>
              <PanelContent className="space-y-3">
                {isBotRunning && (
                  <div className="text-xs text-muted-foreground">
                    Actions apply immediately to the selected live bot.
                  </div>
                )}
                <div className="grid grid-cols-2 gap-2">
                  <Button onClick={handleStart} disabled={!canStart} variant="outline" size="sm" className="border-[hsl(var(--tv-green)/0.4)] text-[hsl(var(--tv-green))] hover:bg-[hsl(var(--tv-green)/0.1)]">
                    Start
                  </Button>
                  <Button onClick={handleStop} disabled={!canStop} variant="outline" size="sm" className="border-[hsl(var(--tv-red)/0.4)] text-[hsl(var(--tv-red))] hover:bg-[hsl(var(--tv-red)/0.1)]">
                    Stop
                  </Button>
                  <Button
                    onClick={handleClosePosition}
                    disabled={!canManagePosition || isClosingPosition}
                    variant="outline"
                    size="sm"
                    className="col-span-2 border-[hsl(var(--tv-amber)/0.4)] text-[hsl(var(--tv-amber))] hover:bg-[hsl(var(--tv-amber)/0.1)]"
                  >
                    {isClosingPosition ? 'Closing...' : 'Close Position'}
                  </Button>
                </div>
              </PanelContent>
            </Panel>

            <Panel>
              <PanelHeader>
                <PanelTitle>Runtime</PanelTitle>
              </PanelHeader>
              <PanelContent className="grid grid-cols-2 gap-3 text-xs">
                <div className="space-y-1 text-muted-foreground">
                  <div>Realized PnL: {formatNumber(selectedBot.stats?.realized_pnl)}</div>
                  <div>Unrealized PnL: {formatNumber(selectedBot.stats?.unrealized_pnl)}</div>
                  <div>Fees Paid: {formatNumber(selectedBot.stats?.fees_paid)}</div>
                  <div>Trades: {selectedBot.stats?.trades ?? 0}</div>
                </div>
                <div className="space-y-1 text-muted-foreground">
                  <div>Net PnL: {formatNumber(selectedBot.stats?.net_pnl)}</div>
                  <div>Position Qty: {formatNumber(selectedBot.stats?.position_qty)}</div>
                  <div>Avg Price: {formatNumber(selectedBot.stats?.position_avg_price)}</div>
                  <div>Orders: {selectedBot.stats?.orders ?? 0}</div>
                </div>
              </PanelContent>
            </Panel>
          </>
        )}

        {activeTab === 'orders' && (
          <Panel>
            <PanelHeader>
              <PanelTitle>Recent Orders</PanelTitle>
            </PanelHeader>
            <PanelContent className="space-y-2 text-xs">
              {isLoading && <div className="text-muted-foreground">Loading...</div>}
              {!isLoading && botOrders.length === 0 && (
                <div className="text-muted-foreground">No orders yet.</div>
              )}
              {!isLoading &&
                botOrders.slice(0, 12).map((order) => {
                  const status = order.status.toLowerCase()
                  const canCancel =
                    order.order_id && (status === 'new' || status === 'partially_filled')
                  return (
                    <div
                      key={order.id}
                      className="rounded-2xl border border-border/70 bg-[hsl(var(--surface-soft)/0.35)] p-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-foreground">
                          {order.side.toUpperCase()} {formatNumber(order.qty)}
                        </span>
                        <span className="text-muted-foreground">{order.status}</span>
                      </div>
                      <div className="mt-2 flex items-center justify-between gap-2 text-muted-foreground">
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
            </PanelContent>
          </Panel>
        )}

        {activeTab === 'fills' && (
          <Panel>
            <PanelHeader>
              <PanelTitle>Recent Fills</PanelTitle>
            </PanelHeader>
            <PanelContent className="space-y-2 text-xs">
              {isLoading && <div className="text-muted-foreground">Loading...</div>}
              {!isLoading && botFills.length === 0 && (
                <div className="text-muted-foreground">No fills yet.</div>
              )}
              {!isLoading &&
                botFills.slice(0, 12).map((fill) => (
                  <div
                    key={fill.id}
                    className="flex justify-between gap-2 rounded-2xl border border-border/70 bg-[hsl(var(--surface-soft)/0.35)] p-3 text-muted-foreground"
                  >
                    <span>{formatNumber(fill.qty)}</span>
                    <span>{formatNumber(fill.price)}</span>
                    <span>{formatNumber(fill.fee)}</span>
                  </div>
                ))}
            </PanelContent>
          </Panel>
        )}

        {activeTab === 'logs' && (
          <Panel>
            <PanelHeader>
              <PanelTitle>Logs</PanelTitle>
            </PanelHeader>
            <PanelContent className="space-y-2 text-xs">
              {isLoading && <div className="text-muted-foreground">Loading...</div>}
              {!isLoading && botLogs.length === 0 && (
                <div className="text-muted-foreground">No logs yet.</div>
              )}
              {!isLoading &&
                botLogs.slice(0, 16).map((log) => {
                  const contextText = formatLogContext(log.context)
                  return (
                    <div
                      key={log.id}
                      className="rounded-2xl border border-border/70 bg-[hsl(var(--surface-soft)/0.35)] p-3"
                    >
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] text-muted-foreground">
                          {formatLogTime(log.created_at)}
                        </span>
                        <span className={`text-[10px] uppercase ${logLevelClass(log.level)}`}>
                          {log.level}
                        </span>
                      </div>
                      <div className="mt-1 text-foreground">{log.message}</div>
                      {contextText && (
                        <div className="mt-1 text-[10px] text-muted-foreground">{contextText}</div>
                      )}
                    </div>
                  )
                })}
            </PanelContent>
          </Panel>
        )}
      </div>
    </div>
  )
}
