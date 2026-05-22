import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { shallow } from 'zustand/shallow'
import { useI18n } from '../i18n'
import type { BotBuilderSeed } from './BotBuilderPanel'
import BotCard from './botsPanel/BotCard'
import BotsPanelEmptyState from './botsPanel/BotsPanelEmptyState'
import { BotsPanelHeader, BotsPanelSummary } from './botsPanel/BotsPanelHeader'
import {
  buildBotsAggregate,
  isBotStats,
} from './botsPanel/botsPanelModel'
import DeleteBotModal from './DeleteBotModal'
import type { BotResponse } from '../lib/api'
import { api } from '../lib/api'
import { loadScriptsByIds } from '../lib/scriptCatalog'
import { useAppEventsStore } from '../store/appEventsStore'
import { PanelContent } from './ui/Panel'

type BotsPanelProps = {
  scriptId?: string | null
  selectedBotId: string | null
  builderActive: boolean
  refreshToken?: number
  onSelectBot: (id: string | null) => void
  onOpenBuilder: () => void
  onDuplicateBot: (seed: BotBuilderSeed) => void
}

type BotListScope = 'all' | 'strategy'

export default function BotsPanel({
  scriptId,
  selectedBotId,
  builderActive,
  refreshToken = 0,
  onSelectBot,
  onOpenBuilder,
  onDuplicateBot,
}: BotsPanelProps) {
  const { t } = useI18n()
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
  const [scope, setScope] = useState<BotListScope>('all')
  const menuRef = useRef<HTMLDivElement | null>(null)
  const hasStrategyScope = Boolean(scriptId)
  const effectiveScope: BotListScope = hasStrategyScope ? scope : 'all'

  const loadBots = useCallback(
    async () => {
      setIsLoading(true)
      try {
        const botList = await api.listBots()
        const scopedBots = scriptId && effectiveScope === 'strategy'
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
        setError(err instanceof Error ? err.message : t('botBuilder.error.loadBots'))
      } finally {
        setIsLoading(false)
      }
    },
    [builderActive, effectiveScope, onSelectBot, scriptId, selectedBotId, t],
  )

  useEffect(() => {
    if (hasStrategyScope || scope === 'all') return
    setScope('all')
  }, [hasStrategyScope, scope])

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

  const handleRunAction = async (bot: BotResponse, action: 'start' | 'stop') => {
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
      setError(err instanceof Error ? err.message : t('botBuilder.error.actionBot', { action }))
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
      setError(err instanceof Error ? err.message : t('botBuilder.error.deleteBot'))
    } finally {
      setIsDeleting(false)
    }
  }

  const aggregate = useMemo(() => buildBotsAggregate(bots), [bots])

  return (
    <>
      <div className="flex h-full min-h-0 flex-col">
        <BotsPanelHeader
          scriptId={effectiveScope === 'strategy' ? scriptId : null}
          totalBots={bots.length}
          runningBots={aggregate.running}
          positionedBots={aggregate.withPosition}
          builderActive={builderActive}
          scope={effectiveScope}
          canFilterByStrategy={hasStrategyScope}
          onScopeChange={setScope}
          onOpenBuilder={onOpenBuilder}
        />

        {bots.length > 0 ? (
          <BotsPanelSummary
            runningBots={aggregate.running}
            netPnl={aggregate.netPnl}
            positionedBots={aggregate.withPosition}
          />
        ) : null}

        {error ? (
          <div className="border-b border-[hsl(var(--tv-red)/0.24)] bg-[hsl(var(--tv-red)/0.1)] px-4 py-3 text-xs text-[hsl(var(--tv-red))]">
            {error}
          </div>
        ) : null}

        <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
          {isLoading && bots.length === 0 ? (
            <PanelContent className="px-0 py-6 text-sm text-muted-foreground">{t('bots.loading')}</PanelContent>
          ) : bots.length === 0 ? (
            <BotsPanelEmptyState onOpenBuilder={onOpenBuilder} />
          ) : (
            <div className="space-y-3 pt-3">
              {bots.map((bot) => (
                <BotCard
                  key={bot.id}
                  bot={bot}
                  scriptName={bot.script_id ? scriptNames[bot.script_id] ?? t('bots.savedScript') : t('bots.detachedBot')}
                  isSelected={selectedBotId === bot.id && !builderActive}
                  isMutating={isMutatingBotId === bot.id}
                  isMenuOpen={menuBotId === bot.id}
                  menuRef={menuRef}
                  onSelect={(botId) => {
                    setMenuBotId(null)
                    onSelectBot(botId)
                  }}
                  onRunAction={(targetBot, action) => void handleRunAction(targetBot, action)}
                  onToggleMenu={(botId) => {
                    setMenuBotId((current) => (current === botId ? null : botId))
                  }}
                  onDuplicateBot={onDuplicateBot}
                  onDeleteBot={(targetBot) => {
                    setDeleteCandidate(targetBot)
                    setMenuBotId(null)
                  }}
                />
              ))}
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
