import { useEffect, useMemo, useState } from 'react'
import { Plus } from 'lucide-react'
import { shallow } from 'zustand/shallow'
import { useI18n } from '../../i18n'
import BotBuilderPanel, { type BotBuilderSeed } from '../BotBuilderPanel'
import BotDetailsRail from '../BotDetailsRail'
import BotChartPanel from '../BotChartPanel'
import BotMarketDataController from '../BotMarketDataController'
import BotsPanel from '../BotsPanel'
import Button from '../ui/Button'
import { useBotDraftStore } from '../../store/botDraftStore'
import { useBotWorkspaceStore } from '../../store/botWorkspaceStore'

type BotsWorkspaceProps = {
  scriptId?: string | null
  routeBotId?: string | null
  onRouteBotChange?: (botId: string | null) => void
}

export default function BotsWorkspace({
  scriptId,
  routeBotId = null,
  onRouteBotChange,
}: BotsWorkspaceProps) {
  const { t } = useI18n()
  const { selectedBotId, view, setSelectedBotId, setView } = useBotWorkspaceStore(
    (state) => ({
      selectedBotId: state.selectedBotId,
      view: state.view,
      setSelectedBotId: state.setSelectedBotId,
      setView: state.setView,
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

  useEffect(() => {
    if (!routeBotId || routeBotId === selectedBotId) return
    setSelectedBotId(routeBotId)
    setView('monitor')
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
    clearDraft()
  }, [clearDraft, draft, setView])

  const isBuilderVisible = view === 'builder'

  const contentGridClassName = useMemo(
    () =>
      isBuilderVisible
        ? 'grid min-h-0 flex-1 gap-3 xl:grid-cols-[minmax(460px,0.34fr)_minmax(0,1fr)] 2xl:grid-cols-[520px_minmax(0,1fr)]'
        : 'grid min-h-0 flex-1 gap-3 xl:grid-cols-[minmax(460px,0.3fr)_minmax(0,1fr)_380px] 2xl:grid-cols-[520px_minmax(0,1fr)_400px]',
    [isBuilderVisible],
  )

  const openFreshBuilder = () => {
    setBuilderSeed(scriptId ? { scriptId } : null)
    setBuilderKey((current) => current + 1)
    setView('builder')
  }

  const openBuilderWithSeed = (seed: BotBuilderSeed) => {
    setBuilderSeed(seed)
    setBuilderKey((current) => current + 1)
    setView('builder')
  }

  const handleCreated = (bot: { id: string }) => {
    setSelectedBotId(bot.id)
    setRefreshToken((current) => current + 1)
    setView('monitor')
    onRouteBotChange?.(bot.id)
  }

  const handleSelectBot = (botId: string | null) => {
    setSelectedBotId(botId)
    setView('monitor')
    onRouteBotChange?.(botId)
  }

  return (
    <main className="flex-1 overflow-hidden px-3 pb-3 lg:px-4 lg:pb-4">
      <div className="flex h-full min-h-0 flex-col gap-4">
        <div className={contentGridClassName}>
          <div className="shell-panel min-h-0 min-w-0 overflow-hidden rounded-lg">
            <BotsPanel
              scriptId={scriptId}
              selectedBotId={selectedBotId}
              builderActive={isBuilderVisible}
              refreshToken={refreshToken}
              onSelectBot={handleSelectBot}
              onOpenBuilder={openFreshBuilder}
              onDuplicateBot={openBuilderWithSeed}
            />
          </div>

          {isBuilderVisible ? (
            <div className="shell-panel min-h-0 min-w-0 overflow-hidden rounded-lg">
              <BotBuilderPanel
                key={builderKey}
                seed={builderSeed}
                onCreated={handleCreated}
                onCancel={() => setView('monitor')}
              />
            </div>
          ) : (
            <>
              <div className="shell-panel flex min-h-0 min-w-0 flex-col overflow-hidden rounded-lg">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/70 px-5 py-4">
                  <div className="min-w-0">
                    <h2 className="text-2xl font-semibold text-foreground">
                      {selectedBotId ? t('bots.monitoring') : t('bots.chooseBot')}
                    </h2>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {selectedBotId
                        ? t('bots.monitoringCopy')
                        : t('bots.chooseBotCopy')}
                    </p>
                  </div>
                  <Button variant="secondary" size="sm" onClick={openFreshBuilder}>
                    <Plus size={14} />
                    {t('bots.newBot')}
                  </Button>
                </div>

                <BotMarketDataController />
                <div className="h-full min-h-0 flex-1 overflow-hidden">
                  <BotChartPanel />
                </div>
              </div>

              <div className="min-h-0 min-w-0">
                <BotDetailsRail />
              </div>
            </>
          )}
        </div>
      </div>
    </main>
  )
}
