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
import { appPermissions, hasPermission } from '../lib/permissions'
import { loadScriptsByIds } from '../lib/scriptCatalog'
import { useAppEventsStore } from '../store/appEventsStore'
import { useAuthStore } from '../store/authStore'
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

type BotListScopeOption = {
  label: string
  running: number
  total: number
  value: string
}

const ALL_BOTS_SCOPE = 'all'

const uniqueScriptIds = (bots: BotResponse[]) =>
  Array.from(
    new Set(
      bots
        .map((bot) => bot.script_id)
        .filter((scriptId): scriptId is string => Boolean(scriptId)),
    ),
  )

const groupBotsByScriptId = (bots: BotResponse[]) => {
  const groupedBots = new Map<string, BotResponse[]>()
  bots.forEach((bot) => {
    if (!bot.script_id) return
    const scriptBots = groupedBots.get(bot.script_id)
    if (scriptBots) {
      scriptBots.push(bot)
      return
    }
    groupedBots.set(bot.script_id, [bot])
  })
  return groupedBots
}

const buildScopeOptions = (
  bots: BotResponse[],
  scriptNames: Record<string, string>,
  fallbackLabel: string,
): BotListScopeOption[] =>
  Array.from(groupBotsByScriptId(bots))
    .map(([scriptId, scriptBots]) => {
      return {
        label: scriptNames[scriptId] ?? fallbackLabel,
        running: buildBotsAggregate(scriptBots).running,
        total: scriptBots.length,
        value: scriptId,
      }
    })
    .sort((left, right) => {
      if (right.running !== left.running) return right.running - left.running
      if (right.total !== left.total) return right.total - left.total
      return left.label.localeCompare(right.label)
    })

const filterBotsByScope = (bots: BotResponse[], scope: string) =>
  scope === ALL_BOTS_SCOPE ? bots : bots.filter((bot) => bot.script_id === scope)

export default function BotsPanel({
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
  const { user } = useAuthStore((state) => ({ user: state.user }), shallow)

  const [bots, setBots] = useState<BotResponse[]>([])
  const [allBotsCount, setAllBotsCount] = useState({ running: 0, total: 0 })
  const [scriptNames, setScriptNames] = useState<Record<string, string>>({})
  const [scopeOptions, setScopeOptions] = useState<BotListScopeOption[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [isMutatingBotId, setIsMutatingBotId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [menuBotId, setMenuBotId] = useState<string | null>(null)
  const [deleteCandidate, setDeleteCandidate] = useState<BotResponse | null>(null)
  const [isDeleting, setIsDeleting] = useState(false)
  const [scope, setScope] = useState(ALL_BOTS_SCOPE)
  const menuRef = useRef<HTMLDivElement | null>(null)
  const canCreateBot = hasPermission(user, appPermissions.bot.write)
  const canControlBot = hasPermission(user, appPermissions.bot.control)

  const loadBots = useCallback(
    async () => {
      setIsLoading(true)
      try {
        const botList = await api.listBots()
        const scriptIds = uniqueScriptIds(botList)
        const scriptList = await loadScriptsByIds(scriptIds).catch(() => [])
        const nextScriptNames = Object.fromEntries(scriptList.map((script) => [script.id, script.name]))
        const nextScopeOptions = buildScopeOptions(botList, nextScriptNames, t('bots.savedScript'))
        const allAggregate = buildBotsAggregate(botList)
        const availableScopes = new Set([
          ALL_BOTS_SCOPE,
          ...nextScopeOptions.map((option) => option.value),
        ])
        const effectiveScope = availableScopes.has(scope) ? scope : ALL_BOTS_SCOPE
        const scopedBots = filterBotsByScope(botList, effectiveScope)

        setBots(scopedBots)
        setAllBotsCount({ running: allAggregate.running, total: botList.length })
        setScriptNames(nextScriptNames)
        setScopeOptions(nextScopeOptions)
        if (effectiveScope !== scope) {
          setScope(effectiveScope)
        }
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
    [builderActive, onSelectBot, scope, selectedBotId, t],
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

  const handleRunAction = async (bot: BotResponse, action: 'start' | 'stop') => {
    if (!canControlBot) {
      setError('Bot control permission is required.')
      return
    }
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
    if (!canCreateBot) {
      setError('Bot write permission is required.')
      return
    }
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
  const hasStartingBot = useMemo(
    () => bots.some((bot) => (bot.status ?? '').toLowerCase() === 'starting'),
    [bots],
  )

  useEffect(() => {
    if (!hasStartingBot) return undefined
    const timer = window.setInterval(() => {
      void loadBots()
    }, 1500)
    return () => window.clearInterval(timer)
  }, [hasStartingBot, loadBots])

  return (
    <>
      <div className="flex h-full min-h-0 flex-col">
        <BotsPanelHeader
          isStrategyScoped={scope !== ALL_BOTS_SCOPE}
          totalBots={bots.length}
          runningBots={aggregate.running}
          positionedBots={aggregate.withPosition}
          builderActive={builderActive}
          allBotsRunning={allBotsCount.running}
          allBotsTotal={allBotsCount.total}
          scope={scope}
          scopeOptions={scopeOptions}
          onScopeChange={setScope}
          onOpenBuilder={onOpenBuilder}
          canCreateBot={canCreateBot}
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

        <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-3">
          {isLoading && bots.length === 0 ? (
            <PanelContent className="px-0 py-6 text-sm text-muted-foreground">{t('bots.loading')}</PanelContent>
          ) : bots.length === 0 ? (
            <BotsPanelEmptyState canCreateBot={canCreateBot} onOpenBuilder={onOpenBuilder} />
          ) : (
            <div className="space-y-2.5 pt-3">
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
                  canControlBot={canControlBot}
                  canWriteBot={canCreateBot}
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
