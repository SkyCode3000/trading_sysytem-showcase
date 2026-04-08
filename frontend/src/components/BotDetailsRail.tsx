import { Activity, ListOrdered, Receipt, RefreshCw, ScrollText } from 'lucide-react'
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
import { cn } from '../lib/cn'
import { loadStrategies } from '../lib/strategyCatalog'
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

type BotDetailsTab = 'overview' | 'orders' | 'fills' | 'logs'

const formatNumber = (value?: number | null, digits = 2) => {
  if (value == null || !Number.isFinite(value)) return '--'
  return value.toLocaleString(undefined, {
    minimumFractionDigits: 0,
    maximumFractionDigits: digits,
  })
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

const formatCompact = (value?: number | null) => {
  if (value == null || !Number.isFinite(value)) return '--'
  return Intl.NumberFormat(undefined, {
    notation: 'compact',
    maximumFractionDigits: 1,
  }).format(value)
}

const formatTime = (timestamp?: number | null) => {
  if (!timestamp || !Number.isFinite(timestamp)) return '--'
  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(timestamp))
}

const formatLogTime = (timestamp: number) =>
  new Intl.DateTimeFormat(undefined, {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).format(new Date(timestamp))

const formatLogContext = (context: Record<string, unknown>) => {
  const text = JSON.stringify(context)
  if (!text || text === '{}') return ''
  return text.length > 160 ? `${text.slice(0, 160)}...` : text
}

const statusBadgeClass = (status?: string | null) => {
  const normalized = status?.toLowerCase()
  if (normalized === 'running') {
    return 'border-[hsl(var(--tv-green)/0.32)] bg-[hsl(var(--tv-green)/0.1)] text-[hsl(var(--tv-green))]'
  }
  if (normalized === 'starting') {
    return 'border-[hsl(var(--tv-amber)/0.32)] bg-[hsl(var(--tv-amber)/0.1)] text-[hsl(var(--tv-amber))]'
  }
  if (normalized === 'error' || normalized === 'failed') {
    return 'border-[hsl(var(--tv-red)/0.32)] bg-[hsl(var(--tv-red)/0.1)] text-[hsl(var(--tv-red))]'
  }
  return 'border-border/75 bg-[hsl(var(--surface-soft)/0.36)] text-muted-foreground'
}

const statusDotClass = (status?: string | null) => {
  const normalized = status?.toLowerCase()
  if (normalized === 'running') return 'bg-[hsl(var(--tv-green))]'
  if (normalized === 'starting') return 'bg-[hsl(var(--tv-amber))]'
  if (normalized === 'error' || normalized === 'failed') return 'bg-[hsl(var(--tv-red))]'
  return 'bg-muted-foreground'
}

const formatStatusLabel = (status?: string | null) => {
  const normalized = status?.toLowerCase()
  if (!normalized) return 'Unknown'
  if (normalized === 'running') return 'Running'
  if (normalized === 'starting') return 'Starting'
  if (normalized === 'stopped') return 'Stopped'
  if (normalized === 'failed') return 'Failed'
  if (normalized === 'error') return 'Error'
  return status ?? 'Unknown'
}

const logLevelClass = (level: string) => {
  const normalized = level.toLowerCase()
  if (normalized === 'error') return 'text-[hsl(var(--tv-red))]'
  if (normalized === 'warn' || normalized === 'warning') return 'text-[hsl(var(--tv-amber))]'
  return 'text-[hsl(var(--tv-green))]'
}

function StatTile({
  label,
  value,
  tone,
}: {
  label: string
  value: string
  tone?: 'positive' | 'negative'
}) {
  return (
    <div className="rounded-[16px] border border-border/70 bg-[hsl(var(--surface-soft)/0.22)] px-3.5 py-3.5">
      <div className="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">{label}</div>
      <div
        className={cn(
          'mt-2 text-[15px] font-semibold text-foreground',
          tone === 'positive' && 'text-[hsl(var(--tv-green))]',
          tone === 'negative' && 'text-[hsl(var(--tv-red))]',
        )}
      >
        {value}
      </div>
    </div>
  )
}

function KeyValueRow({
  label,
  value,
}: {
  label: string
  value: string
}) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-border/55 py-2 last:border-b-0">
      <span className="text-xs uppercase tracking-[0.12em] text-muted-foreground">{label}</span>
      <span className="max-w-[62%] truncate text-sm font-medium text-foreground">{value}</span>
    </div>
  )
}

function TabButton({
  active,
  icon,
  label,
  onClick,
}: {
  active: boolean
  icon: React.ReactNode
  label: string
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-[11px] font-medium transition',
        active
          ? 'border-[hsl(var(--primary)/0.22)] bg-[hsl(var(--surface-soft)/0.8)] text-[hsl(var(--primary)/0.92)]'
          : 'border-border/75 bg-[hsl(var(--surface-soft)/0.24)] text-muted-foreground hover:border-border hover:text-foreground',
      )}
    >
      {icon}
      {label}
    </button>
  )
}

function EmptyPanel({
  title,
  subtitle,
}: {
  title: string
  subtitle: string
}) {
  return (
    <div className="rounded-[16px] border border-dashed border-border/70 bg-[hsl(var(--surface-soft)/0.12)] px-4 py-10 text-center">
      <div className="text-sm font-semibold text-foreground">{title}</div>
      <div className="mt-1 text-xs text-muted-foreground">{subtitle}</div>
    </div>
  )
}

export default function BotDetailsRail() {
  const { selectedBotId } = useBotWorkspaceStore(
    (state) => ({ selectedBotId: state.selectedBotId }),
    shallow,
  )
  const { lastBotUpdate } = useAppEventsStore(
    (state) => ({ lastBotUpdate: state.lastBotUpdate }),
    shallow,
  )

  const [bots, setBots] = useState<BotResponse[]>([])
  const [strategyNames, setStrategyNames] = useState<Record<string, string>>({})
  const [botOrders, setBotOrders] = useState<BotOrderRecord[]>([])
  const [botFills, setBotFills] = useState<BotFillRecord[]>([])
  const [botLogs, setBotLogs] = useState<BotLogRecord[]>([])
  const [isLoading, setIsLoading] = useState(false)
  const [cancelingOrderId, setCancelingOrderId] = useState<string | null>(null)
  const [isClosingPosition, setIsClosingPosition] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [activeTab, setActiveTab] = useState<BotDetailsTab>('overview')

  const loadDetails = useCallback(async (botId: string) => {
    setIsLoading(true)
    setError(null)
    try {
      const [list, orders, fills, logs, strategies] = await Promise.all([
        api.listBots(),
        api.listBotOrders(botId),
        api.listBotFills(botId),
        api.listBotLogs(botId),
        loadStrategies({ maxAgeMs: 60_000 }).catch(() => []),
      ])
      setBots(list)
      setBotOrders(orders)
      setBotFills(fills)
      setBotLogs(logs)
      setStrategyNames(Object.fromEntries(strategies.map((strategy) => [strategy.id, strategy.name])))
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
    void loadDetails(selectedBotId)
  }, [loadDetails, selectedBotId])

  useEffect(() => {
    if (!lastBotUpdate || !selectedBotId || lastBotUpdate.bot_id !== selectedBotId) return
    setBots((previous) =>
      previous.map((bot) =>
        bot.id === lastBotUpdate.bot_id
          ? {
              ...bot,
              status: lastBotUpdate.status,
              stats: (isBotStats(lastBotUpdate.stats) ? lastBotUpdate.stats : null) ?? bot.stats,
              updated_at: lastBotUpdate.updated_at,
            }
          : bot,
      ),
    )
  }, [lastBotUpdate, selectedBotId])

  const selectedBot = useMemo(
    () => bots.find((bot) => bot.id === selectedBotId) ?? null,
    [bots, selectedBotId],
  )

  const selectedStrategyName = useMemo(() => {
    if (!selectedBot?.strategy_id) return 'Detached bot'
    return strategyNames[selectedBot.strategy_id] ?? 'Saved strategy'
  }, [selectedBot, strategyNames])

  const canManagePosition = Boolean(selectedBot && Math.abs(selectedBot.stats?.position_qty ?? 0) > 0)
  const statusNormalized = (selectedBot?.status ?? 'unknown').toLowerCase()
  const canStart = !['running', 'starting'].includes(statusNormalized)
  const canStop = ['running', 'starting'].includes(statusNormalized)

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
      <div className="shell-panel-soft flex h-full items-center justify-center overflow-hidden rounded-[24px] p-6 text-center">
        <div>
          <div className="text-lg font-semibold text-foreground">No bot selected</div>
          <div className="mt-1 text-sm text-muted-foreground">
            Pick a bot from the list to inspect runtime, orders, fills and logs.
          </div>
        </div>
      </div>
    )
  }

  const stats = selectedBot.stats
  const netPnl = stats?.net_pnl ?? null
  const unrealizedPnl = stats?.unrealized_pnl ?? null
  const realizedPnl = stats?.realized_pnl ?? null
  const lastPrice = stats?.last_price ?? null
  const positionQty = stats?.position_qty ?? null
  const avgPrice = stats?.position_avg_price ?? null
  const positionLabel =
    positionQty != null && Math.abs(positionQty) > 0
      ? `${positionQty > 0 ? 'Long' : 'Short'} ${formatNumber(Math.abs(positionQty), 4)}`
      : 'Flat'

  return (
    <div className="shell-panel-soft flex h-full flex-col overflow-hidden rounded-[24px]">
      <div className="border-b border-border/70 px-5 py-4">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-xl font-semibold text-foreground">
                {selectedBot.symbol} {selectedBot.timeframe}
              </h3>
              <span
                className={cn(
                  'rounded-full border px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.14em]',
                  statusBadgeClass(selectedBot.status),
                )}
              >
                {formatStatusLabel(selectedBot.status)}
              </span>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
              <span>{selectedStrategyName}</span>
              <span className="inline-flex items-center gap-2">
                <span className={cn('h-2 w-2 rounded-full', statusDotClass(selectedBot.status))} />
                Updated {formatTime(stats?.last_update ?? selectedBot.updated_at)}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Button variant="secondary" size="sm" onClick={() => void loadDetails(selectedBot.id)}>
              <RefreshCw size={13} />
              Refresh
            </Button>
            <Button
              onClick={handleStart}
              disabled={!canStart}
              variant="outline"
              size="sm"
              className="border-[hsl(var(--tv-green)/0.32)] text-[hsl(var(--tv-green))]"
            >
              Start
            </Button>
            <Button
              onClick={handleStop}
              disabled={!canStop}
              variant="outline"
              size="sm"
              className="border-[hsl(var(--tv-red)/0.32)] text-[hsl(var(--tv-red))]"
            >
              Stop
            </Button>
            <Button
              onClick={handleClosePosition}
              disabled={!canManagePosition || isClosingPosition}
              variant="outline"
              size="sm"
              className="border-[hsl(var(--tv-amber)/0.32)] text-[hsl(var(--tv-amber))]"
            >
              {isClosingPosition ? 'Closing...' : 'Close position'}
            </Button>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          <TabButton
            active={activeTab === 'overview'}
            icon={<Activity size={12} />}
            label="Overview"
            onClick={() => setActiveTab('overview')}
          />
          <TabButton
            active={activeTab === 'orders'}
            icon={<ListOrdered size={12} />}
            label="Orders"
            onClick={() => setActiveTab('orders')}
          />
          <TabButton
            active={activeTab === 'fills'}
            icon={<Receipt size={12} />}
            label="Fills"
            onClick={() => setActiveTab('fills')}
          />
          <TabButton
            active={activeTab === 'logs'}
            icon={<ScrollText size={12} />}
            label="Logs"
            onClick={() => setActiveTab('logs')}
          />
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-5">
        {error ? (
          <div className="mb-4 rounded-[14px] border border-[hsl(var(--tv-red)/0.28)] bg-[hsl(var(--tv-red)/0.1)] px-3 py-3 text-xs text-[hsl(var(--tv-red))]">
            {error}
          </div>
        ) : null}

        {activeTab === 'overview' ? (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <StatTile
                label="Net PnL"
                value={formatSignedNumber(netPnl, 2)}
                tone={netPnl != null && netPnl > 0 ? 'positive' : netPnl != null && netPnl < 0 ? 'negative' : undefined}
              />
              <StatTile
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
              <StatTile label="Position" value={positionLabel} />
              <StatTile label="Last price" value={formatNumber(lastPrice, 4)} />
              <StatTile label="Realized" value={formatSignedNumber(realizedPnl, 2)} />
              <StatTile label="Avg price" value={formatNumber(avgPrice, 4)} />
              <StatTile label="Fees paid" value={formatNumber(stats?.fees_paid, 2)} />
              <StatTile label="Trades / Orders" value={`${formatCompact(stats?.trades)} / ${formatCompact(stats?.orders)}`} />
            </div>

            <div className="grid gap-4 xl:grid-cols-2">
              <Panel>
                <PanelHeader className="px-4 py-3">
                  <PanelTitle className="text-sm">Execution context</PanelTitle>
                </PanelHeader>
                <PanelContent className="px-4 py-3">
                  <KeyValueRow label="Strategy" value={selectedStrategyName} />
                  <KeyValueRow label="Symbol" value={selectedBot.symbol} />
                  <KeyValueRow label="Timeframe" value={selectedBot.timeframe} />
                  <KeyValueRow label="Mode" value={selectedBot.mode} />
                  <KeyValueRow label="Created" value={formatTime(selectedBot.created_at)} />
                  <KeyValueRow label="Updated" value={formatTime(stats?.last_update ?? selectedBot.updated_at)} />
                </PanelContent>
              </Panel>

              <Panel>
                <PanelHeader className="px-4 py-3">
                  <PanelTitle className="text-sm">Latest activity</PanelTitle>
                </PanelHeader>
                <PanelContent className="space-y-3 px-4 py-3">
                  <div className="rounded-[14px] border border-border/70 bg-[hsl(var(--surface-soft)/0.18)] px-3 py-3">
                    <div className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">Last order</div>
                    {botOrders[0] ? (
                      <div className="mt-2 text-sm text-foreground">
                        {botOrders[0].side.toUpperCase()} {formatNumber(botOrders[0].qty, 4)} {botOrders[0].order_type}
                        <div className="mt-1 text-xs text-muted-foreground">
                          {formatTime(botOrders[0].created_at)} • {botOrders[0].status}
                        </div>
                      </div>
                    ) : (
                      <div className="mt-2 text-sm text-muted-foreground">No orders yet</div>
                    )}
                  </div>

                  <div className="rounded-[14px] border border-border/70 bg-[hsl(var(--surface-soft)/0.18)] px-3 py-3">
                    <div className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">Last fill</div>
                    {botFills[0] ? (
                      <div className="mt-2 text-sm text-foreground">
                        {formatNumber(botFills[0].qty, 4)} @ {formatNumber(botFills[0].price, 4)}
                        <div className="mt-1 text-xs text-muted-foreground">
                          {formatTime(botFills[0].timestamp)} • fee {formatNumber(botFills[0].fee, 4)}
                        </div>
                      </div>
                    ) : (
                      <div className="mt-2 text-sm text-muted-foreground">No fills yet</div>
                    )}
                  </div>

                  <div className="rounded-[14px] border border-border/70 bg-[hsl(var(--surface-soft)/0.18)] px-3 py-3">
                    <div className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">Last log</div>
                    {botLogs[0] ? (
                      <div className="mt-2 text-sm text-foreground">
                        {botLogs[0].message}
                        <div className="mt-1 text-xs text-muted-foreground">
                          {formatTime(botLogs[0].created_at)} • {botLogs[0].level}
                        </div>
                      </div>
                    ) : (
                      <div className="mt-2 text-sm text-muted-foreground">No logs yet</div>
                    )}
                  </div>
                </PanelContent>
              </Panel>
            </div>
          </div>
        ) : null}

        {activeTab === 'orders' ? (
          <Panel>
            <PanelHeader className="px-4 py-3">
              <PanelTitle className="text-sm">Recent orders</PanelTitle>
            </PanelHeader>
            <PanelContent className="space-y-2 px-4 py-4">
              {isLoading ? (
                <div className="text-sm text-muted-foreground">Loading orders...</div>
              ) : botOrders.length === 0 ? (
                <EmptyPanel title="No orders yet" subtitle="Once the bot submits orders, they will appear here." />
              ) : (
                botOrders.slice(0, 16).map((order) => {
                  const status = order.status.toLowerCase()
                  const canCancel = order.order_id && (status === 'new' || status === 'partially_filled')
                  return (
                    <div
                      key={order.id}
                      className="rounded-[16px] border border-border/70 bg-[hsl(var(--surface-soft)/0.18)] px-3 py-3"
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div>
                          <div className="text-sm font-semibold text-foreground">
                            {order.side.toUpperCase()} {formatNumber(order.qty, 4)}
                          </div>
                          <div className="mt-1 text-xs text-muted-foreground">
                            {order.order_type} • {formatTime(order.created_at)}
                          </div>
                        </div>
                        <div className="text-right">
                          <div className="text-sm font-medium text-foreground">
                            {formatNumber(order.avg_fill_price ?? order.price, 4)}
                          </div>
                          <div className="mt-1 text-xs text-muted-foreground">{order.status}</div>
                        </div>
                      </div>

                      <div className="mt-3 flex items-center justify-between gap-3 text-xs text-muted-foreground">
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                          <span>Filled {formatNumber(order.filled_qty, 4)}</span>
                          <span>Limit {formatNumber(order.price, 4)}</span>
                        </div>
                        <Button
                          onClick={() => order.order_id && handleCancelOrder(order.order_id)}
                          disabled={!canCancel || cancelingOrderId === order.order_id}
                          variant="secondary"
                          size="xs"
                          className="rounded-full"
                        >
                          {cancelingOrderId === order.order_id ? '...' : 'Cancel'}
                        </Button>
                      </div>
                    </div>
                  )
                })
              )}
            </PanelContent>
          </Panel>
        ) : null}

        {activeTab === 'fills' ? (
          <Panel>
            <PanelHeader className="px-4 py-3">
              <PanelTitle className="text-sm">Recent fills</PanelTitle>
            </PanelHeader>
            <PanelContent className="space-y-2 px-4 py-4">
              {isLoading ? (
                <div className="text-sm text-muted-foreground">Loading fills...</div>
              ) : botFills.length === 0 ? (
                <EmptyPanel title="No fills yet" subtitle="Executed trades will appear here with size, price and fee." />
              ) : (
                botFills.slice(0, 20).map((fill) => (
                  <div
                    key={fill.id}
                    className="flex items-center justify-between gap-3 rounded-[16px] border border-border/70 bg-[hsl(var(--surface-soft)/0.18)] px-3 py-3"
                  >
                    <div>
                      <div className="text-sm font-semibold text-foreground">
                        {formatNumber(fill.qty, 4)} @ {formatNumber(fill.price, 4)}
                      </div>
                      <div className="mt-1 text-xs text-muted-foreground">{formatTime(fill.timestamp)}</div>
                    </div>
                    <div className="text-right text-xs text-muted-foreground">
                      <div>Fee {formatNumber(fill.fee, 4)}</div>
                      <div className="mt-1 font-mono text-[11px] text-foreground/72">{fill.order_id ?? 'manual'}</div>
                    </div>
                  </div>
                ))
              )}
            </PanelContent>
          </Panel>
        ) : null}

        {activeTab === 'logs' ? (
          <Panel>
            <PanelHeader className="px-4 py-3">
              <PanelTitle className="text-sm">Runtime logs</PanelTitle>
            </PanelHeader>
            <PanelContent className="space-y-2 px-4 py-4">
              {isLoading ? (
                <div className="text-sm text-muted-foreground">Loading logs...</div>
              ) : botLogs.length === 0 ? (
                <EmptyPanel title="No logs yet" subtitle="Execution events, warnings and errors will land here." />
              ) : (
                botLogs.slice(0, 24).map((log) => {
                  const contextText = formatLogContext(log.context)
                  return (
                    <div
                      key={log.id}
                      className="rounded-[16px] border border-border/70 bg-[hsl(var(--surface-soft)/0.18)] px-3 py-3"
                    >
                      <div className="flex items-center gap-2 text-[10px] text-muted-foreground">
                        <span>{formatLogTime(log.created_at)}</span>
                        <span className={cn('font-semibold uppercase tracking-[0.14em]', logLevelClass(log.level))}>
                          {log.level}
                        </span>
                      </div>
                      <div className="mt-2 text-sm text-foreground">{log.message}</div>
                      {contextText ? (
                        <div className="mt-2 rounded-[12px] bg-[hsl(var(--surface-soft)/0.28)] px-2.5 py-2 font-mono text-[11px] text-muted-foreground">
                          {contextText}
                        </div>
                      ) : null}
                    </div>
                  )
                })
              )}
            </PanelContent>
          </Panel>
        ) : null}
      </div>
    </div>
  )
}
