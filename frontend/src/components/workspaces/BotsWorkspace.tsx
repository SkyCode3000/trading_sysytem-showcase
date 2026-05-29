import { Activity, List, PanelRight, PlusCircle } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { shallow } from 'zustand/shallow'
import { useI18n } from '../../i18n'
import { cn } from '../../lib/cn'
import { useResponsiveLayout } from '../../lib/responsiveLayout'
import {
  readUserSettings,
  updateUserSettings,
  type BotsWorkspaceCompactView,
} from '../../lib/userSettings'
import BotBuilderPanel, { type BotBuilderSeed } from '../BotBuilderPanel'
import BotDetailsRail from '../BotDetailsRail'
import BotChartPanel from '../BotChartPanel'
import BotMarketDataController from '../BotMarketDataController'
import BotsPanel from '../BotsPanel'
import {
  formatNumber,
  formatSignedNumber,
  formatStatusLabel,
  statusBadgeClass,
} from '../botDetails/botDetailsFormatters'
import EditorWorkspaceResizeHandle from './editorWorkspace/EditorWorkspaceResizeHandle'
import useBotsWorkspaceLayout from './botsWorkspace/useBotsWorkspaceLayout'
import AdaptivePaneTabs, { type AdaptivePaneTabItem } from '../ui/AdaptivePaneTabs'
import { useBotChartStore } from '../../store/botChartStore'
import { useBotDraftStore } from '../../store/botDraftStore'
import { useBotWorkspaceStore } from '../../store/botWorkspaceStore'

type BotsWorkspaceProps = {
  scriptId?: string | null
  routeBotId?: string | null
  onRouteBotChange?: (botId: string | null) => void
}

function MonitorMetric({
  label,
  value,
  tone,
}: {
  label: string
  value: string
  tone?: 'positive' | 'negative'
}) {
  return (
    <div className="min-w-0 rounded-md border border-border/60 bg-[hsl(var(--surface-soft)/0.18)] px-2.5 py-1.5">
      <div className="truncate text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
        {label}
      </div>
      <div
        className={cn(
          'mt-1 truncate text-xs font-semibold text-foreground',
          tone === 'positive' && 'text-[hsl(var(--tv-green))]',
          tone === 'negative' && 'text-[hsl(var(--tv-red))]',
        )}
      >
        {value}
      </div>
    </div>
  )
}

export default function BotsWorkspace({
  scriptId,
  routeBotId = null,
  onRouteBotChange,
}: BotsWorkspaceProps) {
  const { t } = useI18n()
  const layout = useBotsWorkspaceLayout()
  const responsiveLayout = useResponsiveLayout()
  const { selectedBotId, view, setSelectedBotId, setView } = useBotWorkspaceStore(
    (state) => ({
      selectedBotId: state.selectedBotId,
      view: state.view,
      setSelectedBotId: state.setSelectedBotId,
      setView: state.setView,
    }),
    shallow,
  )
  const { selectedBot, scriptMetadata } = useBotChartStore(
    (state) => ({
      selectedBot: state.selectedBot,
      scriptMetadata: state.scriptMetadata,
    }),
    shallow,
  )
  const { draft, clearDraft } = useBotDraftStore(
    (state) => ({
      draft: state.draft,
      clearDraft: state.clearDraft,
    }),
    shallow,
  )
  const [builderSeed, setBuilderSeed] = useState<BotBuilderSeed | null>(null)
  const [builderKey, setBuilderKey] = useState(0)
  const [refreshToken, setRefreshToken] = useState(0)
  const [compactView, setCompactView] = useState<BotsWorkspaceCompactView>(
    () => readUserSettings().botsWorkspace?.compactView ?? 'list'
  )

  useEffect(() => {
    if (!routeBotId || routeBotId === selectedBotId) return
    setSelectedBotId(routeBotId)
    setView('monitor')
    setCompactView('monitor')
  }, [routeBotId, selectedBotId, setSelectedBotId, setView])

  useEffect(() => {
    if (!draft) return
    setBuilderSeed({
      scriptId: draft.scriptId,
      symbol: draft.symbol,
      timeframe: draft.timeframe,
      inputs: draft.inputs,
    })
    setBuilderKey((current) => current + 1)
    setView('builder')
    setCompactView('builder')
    clearDraft()
  }, [clearDraft, draft, setView])

  useEffect(() => {
    if (!responsiveLayout.isCompact) return
    const timer = window.setTimeout(() => {
      updateUserSettings({
        botsWorkspace: {
          compactView,
        },
      })
    }, 120)
    return () => window.clearTimeout(timer)
  }, [compactView, responsiveLayout.isCompact])

  useEffect(() => {
    if (!responsiveLayout.isCompact || view !== 'builder') return
    setCompactView('builder')
  }, [responsiveLayout.isCompact, view])

  useEffect(() => {
    if (!responsiveLayout.isCompact || compactView !== 'details' || selectedBotId) return
    setCompactView('list')
  }, [compactView, responsiveLayout.isCompact, selectedBotId])

  const isBuilderVisible = view === 'builder'

  const workspaceGridClassName = useMemo(
    () =>
      isBuilderVisible
        ? 'grid min-h-0 flex-1 gap-3 xl:grid-cols-[minmax(380px,0.28fr)_minmax(0,1fr)] 2xl:grid-cols-[460px_minmax(0,1fr)]'
        : 'grid min-h-0 flex-1 gap-3 xl:grid-cols-[minmax(380px,0.27fr)_minmax(0,1fr)] 2xl:grid-cols-[460px_minmax(0,1fr)]',
    [isBuilderVisible],
  )

  const openFreshBuilder = () => {
    setBuilderSeed(scriptId ? { scriptId } : null)
    setBuilderKey((current) => current + 1)
    setView('builder')
    setCompactView('builder')
  }

  const openBuilderWithSeed = (seed: BotBuilderSeed) => {
    setBuilderSeed(seed)
    setBuilderKey((current) => current + 1)
    setView('builder')
    setCompactView('builder')
  }

  const handleCreated = (bot: { id: string }) => {
    setSelectedBotId(bot.id)
    setRefreshToken((current) => current + 1)
    setView('monitor')
    setCompactView('monitor')
    onRouteBotChange?.(bot.id)
  }

  const handleSelectBot = (botId: string | null) => {
    setSelectedBotId(botId)
    setView('monitor')
    setCompactView(botId ? 'monitor' : 'list')
    onRouteBotChange?.(botId)
  }
  const stats = selectedBot?.stats
  const scriptTitle = scriptMetadata?.shorttitle || scriptMetadata?.title || t('bots.savedScript')
  const positionLabel =
    stats?.position_qty != null && Math.abs(stats.position_qty) > 1e-12
      ? `${stats.position_qty > 0 ? t('bots.position.long') : t('bots.position.short')} ${formatNumber(Math.abs(stats.position_qty), 4)} @ ${formatNumber(stats.position_avg_price, 4)}`
      : t('bots.position.flat')
  const netPnl = stats?.net_pnl ?? null
  const netPnlTone = netPnl != null && netPnl > 0 ? 'positive' : netPnl != null && netPnl < 0 ? 'negative' : undefined
  const compactTabs: AdaptivePaneTabItem<BotsWorkspaceCompactView>[] = [
    { id: 'list', label: t('bots.strategyBots'), icon: <List size={14} /> },
    { id: 'monitor', label: t('bots.monitoring'), icon: <Activity size={14} /> },
    {
      id: 'details',
      label: 'Details',
      icon: <PanelRight size={14} />,
      disabled: !selectedBotId,
    },
    { id: 'builder', label: t('bots.newBot'), icon: <PlusCircle size={14} /> },
  ]
  const handleCompactViewChange = (nextView: BotsWorkspaceCompactView) => {
    setCompactView(nextView)
    if (nextView === 'builder') {
      if (view !== 'builder') {
        setBuilderSeed(scriptId ? { scriptId } : null)
        setBuilderKey((current) => current + 1)
      }
      setView('builder')
      return
    }
    if (view === 'builder') {
      setView('monitor')
    }
  }

  if (responsiveLayout.isCompact) {
    return (
      <main className="flex-1 overflow-y-auto px-3 pb-3 sm:px-4 sm:pb-4">
        <div className="flex min-h-full flex-col gap-3 overflow-visible">
          <AdaptivePaneTabs
            items={compactTabs}
            value={compactView}
            onChange={handleCompactViewChange}
            ariaLabel="Bots panels"
          />

          {compactView === 'list' ? (
            <section className="shell-panel min-h-[calc(100dvh-210px)] overflow-hidden rounded-lg">
              <BotsPanel
                scriptId={scriptId}
                selectedBotId={selectedBotId}
                builderActive={isBuilderVisible}
                refreshToken={refreshToken}
                onSelectBot={handleSelectBot}
                onOpenBuilder={openFreshBuilder}
                onDuplicateBot={openBuilderWithSeed}
              />
            </section>
          ) : null}

          {compactView === 'builder' ? (
            <section className="shell-panel min-h-[calc(100dvh-210px)] overflow-hidden rounded-lg">
              <BotBuilderPanel
                key={builderKey}
                seed={builderSeed}
                onCreated={handleCreated}
                onCancel={() => {
                  setView('monitor')
                  setCompactView(selectedBotId ? 'monitor' : 'list')
                }}
              />
            </section>
          ) : null}

          {compactView === 'monitor' ? (
            <section className="shell-panel flex min-h-[calc(100dvh-210px)] min-w-0 flex-col overflow-hidden rounded-lg">
              <div className="grid gap-3 border-b border-border/70 px-4 py-3">
                <div className="min-w-0">
                  {selectedBot ? (
                    <>
                      <div className="flex min-w-0 flex-wrap items-center gap-2">
                        <h2 className="truncate font-mono text-lg font-semibold text-foreground">
                          {selectedBot.symbol} {selectedBot.timeframe}
                        </h2>
                        <span
                          className={cn(
                            'rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.14em]',
                            statusBadgeClass(selectedBot.status),
                          )}
                        >
                          {formatStatusLabel(t, selectedBot.status)}
                        </span>
                      </div>
                      <p className="mt-1 truncate text-sm text-muted-foreground">{scriptTitle}</p>
                    </>
                  ) : (
                    <>
                      <h2 className="truncate text-lg font-semibold text-foreground">
                        {selectedBotId ? t('bots.monitoring') : t('bots.chooseBot')}
                      </h2>
                      <p className="mt-1 text-sm leading-5 text-muted-foreground">
                        {selectedBotId ? t('bots.monitoringCopy') : t('bots.chooseBotCopy')}
                      </p>
                    </>
                  )}
                </div>
                {selectedBot ? (
                  <div className="grid min-w-0 grid-cols-2 gap-2">
                    <MonitorMetric label={t('bots.netPnl')} value={formatSignedNumber(netPnl, 2)} tone={netPnlTone} />
                    <MonitorMetric label={t('bots.position')} value={positionLabel} />
                    <MonitorMetric label={t('botDetails.lastPrice')} value={formatNumber(stats?.last_price, 4)} />
                    <MonitorMetric
                      label={t('botDetails.tradesOrders')}
                      value={`${formatNumber(stats?.trades, 0)} / ${formatNumber(stats?.orders, 0)}`}
                    />
                  </div>
                ) : null}
              </div>

              <BotMarketDataController />
              <div className="min-h-[360px] flex-1 overflow-hidden">
                <BotChartPanel />
              </div>
            </section>
          ) : null}

          {compactView === 'details' ? (
            <section className="shell-panel min-h-[calc(100dvh-210px)] overflow-hidden rounded-lg">
              <BotDetailsRail />
            </section>
          ) : null}
        </div>
      </main>
    )
  }

  return (
    <main className="flex-1 overflow-hidden px-3 pb-3 lg:px-4 lg:pb-4">
      <div className="flex h-full min-h-0 flex-col">
        <div className={workspaceGridClassName}>
          <aside className="shell-panel min-h-0 min-w-0 overflow-hidden rounded-lg">
            <BotsPanel
              scriptId={scriptId}
              selectedBotId={selectedBotId}
              builderActive={isBuilderVisible}
              refreshToken={refreshToken}
              onSelectBot={handleSelectBot}
              onOpenBuilder={openFreshBuilder}
              onDuplicateBot={openBuilderWithSeed}
            />
          </aside>

          {isBuilderVisible ? (
            <section className="shell-panel min-h-0 min-w-0 overflow-hidden rounded-lg">
              <BotBuilderPanel
                key={builderKey}
                seed={builderSeed}
                onCreated={handleCreated}
                onCancel={() => setView('monitor')}
              />
            </section>
          ) : (
            <section className="flex h-full min-h-0 min-w-0 flex-col overflow-hidden">
              <div className="shell-panel flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-lg">
                <div className="grid gap-3 border-b border-border/70 px-4 py-3 xl:grid-cols-[minmax(0,1fr)_minmax(420px,0.72fr)] xl:items-center">
                  <div className="min-w-0">
                    {selectedBot ? (
                      <>
                        <div className="flex min-w-0 flex-wrap items-center gap-2">
                          <h2 className="truncate font-mono text-xl font-semibold text-foreground">
                            {selectedBot.symbol} {selectedBot.timeframe}
                          </h2>
                          <span
                            className={cn(
                              'rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.14em]',
                              statusBadgeClass(selectedBot.status),
                            )}
                          >
                            {formatStatusLabel(t, selectedBot.status)}
                          </span>
                        </div>
                        <p className="mt-1 truncate text-sm text-muted-foreground">{scriptTitle}</p>
                      </>
                    ) : (
                      <>
                        <h2 className="truncate text-xl font-semibold text-foreground">
                          {selectedBotId ? t('bots.monitoring') : t('bots.chooseBot')}
                        </h2>
                        <p className="mt-1 truncate text-sm text-muted-foreground">
                          {selectedBotId ? t('bots.monitoringCopy') : t('bots.chooseBotCopy')}
                        </p>
                      </>
                    )}
                  </div>
                  {selectedBot ? (
                    <div className="grid min-w-0 grid-cols-2 gap-2 xl:grid-cols-4">
                      <MonitorMetric label={t('bots.netPnl')} value={formatSignedNumber(netPnl, 2)} tone={netPnlTone} />
                      <MonitorMetric label={t('bots.position')} value={positionLabel} />
                      <MonitorMetric label={t('botDetails.lastPrice')} value={formatNumber(stats?.last_price, 4)} />
                      <MonitorMetric
                        label={t('botDetails.tradesOrders')}
                        value={`${formatNumber(stats?.trades, 0)} / ${formatNumber(stats?.orders, 0)}`}
                      />
                    </div>
                  ) : null}
                </div>

                <BotMarketDataController />
                <div className="h-full min-h-0 flex-1 overflow-hidden">
                  <BotChartPanel />
                </div>
              </div>

              <EditorWorkspaceResizeHandle direction="row" onMouseDown={layout.startInspectorDrag} />

              <div
                style={{ height: layout.inspectorHeight }}
                className="min-h-0 min-w-0 flex-shrink-0 overflow-hidden"
              >
                <BotDetailsRail />
              </div>
            </section>
          )}
        </div>
      </div>
    </main>
  )
}
