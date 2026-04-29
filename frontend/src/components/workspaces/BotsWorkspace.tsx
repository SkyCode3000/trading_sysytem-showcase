import { useEffect, useMemo, useState } from 'react'
import { Plus } from 'lucide-react'
import { shallow } from 'zustand/shallow'
import BotBuilderPanel, { type BotBuilderSeed } from '../BotBuilderPanel'
import BotDetailsRail from '../BotDetailsRail'
import BotChartPanel from '../BotChartPanel'
import BotMarketDataController from '../BotMarketDataController'
import BotsPanel from '../BotsPanel'
import StrategyControlCard from '../StrategyControlCard'
import ControlObserverPanel from '../ControlObserverPanel'
import Button from '../ui/Button'
import { api } from '../../lib/api'
import { useAppStore } from '../../store/appStore'
import { useBotDraftStore } from '../../store/botDraftStore'
import { useBotWorkspaceStore } from '../../store/botWorkspaceStore'

type BotsWorkspaceProps = {
  onOpenStudio?: () => void
  onOpenOptimizer?: () => void
}

export default function BotsWorkspace({
  onOpenStudio,
  onOpenOptimizer,
}: BotsWorkspaceProps) {
  const { selectedBotId, lastOpenedScriptId, view, setSelectedBotId, setView } = useBotWorkspaceStore(
    (state) => ({
      selectedBotId: state.selectedBotId,
      lastOpenedScriptId: state.lastOpenedScriptId,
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
  const currentScript = useAppStore((state) => state.currentScript)
  const [builderSeed, setBuilderSeed] = useState<BotBuilderSeed | null>(null)
  const [builderKey, setBuilderKey] = useState(0)
  const [refreshToken, setRefreshToken] = useState(0)
  const [selectedBotScriptId, setSelectedBotScriptId] = useState<string | null>(null)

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
  const controlScriptId = selectedBotScriptId ?? lastOpenedScriptId ?? currentScript?.id ?? null
  const controlScriptName = selectedBotScriptId ? null : currentScript?.name ?? null

  useEffect(() => {
    if (!selectedBotId) {
      setSelectedBotScriptId(null)
      return
    }
    let cancelled = false
    void api
      .listBots()
      .then((bots) => {
        if (cancelled) return
        const bot = bots.find((item) => item.id === selectedBotId)
        setSelectedBotScriptId(bot?.script_id ?? null)
      })
      .catch(() => {
        if (!cancelled) setSelectedBotScriptId(null)
      })
    return () => {
      cancelled = true
    }
  }, [selectedBotId])

  const contentGridClassName = useMemo(
    () =>
      isBuilderVisible
        ? 'grid min-h-0 flex-1 gap-4 xl:grid-cols-[408px_minmax(0,1fr)]'
        : 'grid min-h-0 flex-1 gap-4 xl:grid-cols-[408px_minmax(0,1fr)_360px]',
    [isBuilderVisible],
  )

  const openFreshBuilder = () => {
    setBuilderSeed(null)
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
  }

  const handleSelectBot = (botId: string | null) => {
    setSelectedBotId(botId)
    setView('monitor')
  }

  return (
    <main className="flex-1 overflow-hidden px-4 pb-4">
      <div className="flex h-full min-h-0 flex-col gap-4">
        <StrategyControlCard
          scriptId={controlScriptId}
          scriptName={controlScriptName}
          context="bots"
          compact
          onOpenStudio={onOpenStudio}
          onOpenLab={onOpenOptimizer}
        />
        <ControlObserverPanel />

        <div className={contentGridClassName}>
          <div className="shell-panel min-h-0 overflow-hidden rounded-lg">
            <BotsPanel
              selectedBotId={selectedBotId}
              builderActive={isBuilderVisible}
              refreshToken={refreshToken}
              onSelectBot={handleSelectBot}
              onOpenBuilder={openFreshBuilder}
              onDuplicateBot={openBuilderWithSeed}
            />
          </div>

          {isBuilderVisible ? (
            <div className="shell-panel min-h-0 overflow-hidden rounded-lg">
              <BotBuilderPanel
                key={builderKey}
                seed={builderSeed}
                onCreated={handleCreated}
                onCancel={() => setView('monitor')}
              />
            </div>
          ) : (
            <>
              <div className="shell-panel flex min-h-0 flex-col overflow-hidden rounded-lg">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/70 px-5 py-4">
                  <div className="min-w-0">
                    <h2 className="text-2xl font-semibold text-foreground">
                      {selectedBotId ? 'Bot monitoring' : 'Choose a bot'}
                    </h2>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {selectedBotId
                        ? 'Chart, position state and intervention controls.'
                        : 'Select a bot from the list or create a paper/live draft.'}
                    </p>
                  </div>
                  <Button variant="secondary" size="sm" onClick={openFreshBuilder}>
                    <Plus size={14} />
                    New bot
                  </Button>
                </div>

                <BotMarketDataController />
                <div className="h-full min-h-0 flex-1 overflow-hidden">
                  <BotChartPanel />
                </div>
              </div>

              <div className="min-h-0">
                <BotDetailsRail />
              </div>
            </>
          )}
        </div>
      </div>
    </main>
  )
}
