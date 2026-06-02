import { useCallback, useEffect, useMemo, useState } from 'react'
import { shallow } from 'zustand/shallow'
import {
  loadScript,
  loadScriptsByIds,
  toScriptListItem,
  toScriptListItems,
  upsertCachedScript,
} from '../../lib/scriptCatalog'
import { useAppStore } from '../../store/appStore'
import ControlObserverPanel from '../ControlObserverPanel'
import ScriptSearchModal from '../ScriptSearchModal'
import StrategyLabDetailPanel from './lab/StrategyLabDetailPanel'
import StrategyLabListPanel from './lab/StrategyLabListPanel'
import {
  initialLabSettings,
  persistLabState,
  type LabScript,
} from './lab/strategyLabModel'

type StrategyLabWorkspaceProps = {
  onOpenStudio?: () => void
  onOpenScan?: () => void
  onOpenBots?: () => void
  onOpenLibrary?: () => void
}

const STRATEGY_SEARCH_KINDS = ['strategy'] as const

export default function StrategyLabWorkspace({
  onOpenStudio,
  onOpenScan,
  onOpenBots,
  onOpenLibrary,
}: StrategyLabWorkspaceProps) {
  const { currentScript, scripts, setCode, setCurrentScript, setGlobalError, setScripts } = useAppStore(
    (state) => ({
      currentScript: state.currentScript,
      scripts: state.scripts,
      setCode: state.setCode,
      setCurrentScript: state.setCurrentScript,
      setGlobalError: state.setGlobalError,
      setScripts: state.setScripts,
    }),
    shallow,
  )
  const [scriptIds, setScriptIds] = useState<string[]>(() => initialLabSettings?.scriptIds ?? [])
  const [selectedScriptId, setSelectedScriptId] = useState<string | null>(
    () => initialLabSettings?.selectedScriptId ?? initialLabSettings?.scriptIds?.[0] ?? null,
  )
  const [trackedScripts, setTrackedScripts] = useState<LabScript[]>([])
  const [isAddModalOpen, setIsAddModalOpen] = useState(false)
  const [isOpeningStudio, setIsOpeningStudio] = useState(false)

  useEffect(() => {
    if (scriptIds.length === 0) {
      setTrackedScripts([])
      return
    }

    let cancelled = false
    void loadScriptsByIds(scriptIds)
      .then((items) => {
        if (cancelled) return
        const byId = new Map(items.map((item) => [item.id, item]))
        setTrackedScripts((previous) =>
          scriptIds.map((scriptId) => {
            const loaded = byId.get(scriptId)
            const existing = previous.find((item) => item.id === scriptId)
            return {
              id: scriptId,
              name: loaded?.name ?? existing?.name ?? 'Strategy',
              kind: loaded?.kind ?? existing?.kind ?? 'strategy',
              is_public: loaded?.is_public ?? existing?.is_public,
              isPublic: existing?.isPublic,
            }
          }),
        )
      })
      .catch(() => {
        if (!cancelled) {
          setTrackedScripts((previous) =>
            scriptIds.map((scriptId) => previous.find((item) => item.id === scriptId) ?? {
              id: scriptId,
              name: 'Strategy',
              kind: 'strategy',
            }),
          )
        }
      })

    return () => {
      cancelled = true
    }
  }, [scriptIds])

  const selectedScript = useMemo(
    () => trackedScripts.find((script) => script.id === selectedScriptId) ?? null,
    [selectedScriptId, trackedScripts],
  )

  const updateTrackedIds = useCallback((nextIds: string[], nextSelectedId: string | null) => {
    setScriptIds(nextIds)
    setSelectedScriptId(nextSelectedId)
    persistLabState(nextIds, nextSelectedId)
  }, [])

  const addScript = useCallback(
    (scriptId: string, script?: LabScript) => {
      setTrackedScripts((previous) => {
        if (!script) return previous
        const exists = previous.some((item) => item.id === script.id)
        return exists
          ? previous.map((item) => (item.id === script.id ? { ...item, ...script } : item))
          : [script, ...previous]
      })
      setScriptIds((previous) => {
        const nextIds = [scriptId, ...previous.filter((id) => id !== scriptId)]
        setSelectedScriptId(scriptId)
        persistLabState(nextIds, scriptId)
        return nextIds
      })
    },
    [],
  )

  const addCurrentScript = useCallback(() => {
    if (!currentScript) return
    addScript(currentScript.id, {
      id: currentScript.id,
      name: currentScript.name,
      kind: currentScript.kind ?? 'strategy',
      isPublic: currentScript.isPublic,
    })
  }, [addScript, currentScript])

  const removeScript = useCallback(
    (scriptId: string) => {
      const nextIds = scriptIds.filter((id) => id !== scriptId)
      const nextSelectedId =
        selectedScriptId === scriptId ? nextIds[0] ?? null : selectedScriptId
      setTrackedScripts((previous) => previous.filter((script) => script.id !== scriptId))
      updateTrackedIds(nextIds, nextSelectedId)
    },
    [scriptIds, selectedScriptId, updateTrackedIds],
  )

  const selectScript = useCallback(
    (scriptId: string) => {
      setSelectedScriptId(scriptId)
      persistLabState(scriptIds, scriptId)
    },
    [scriptIds],
  )

  const openScriptInStudio = useCallback(
    async (scriptId: string) => {
      setIsOpeningStudio(true)
      try {
        const loaded = await loadScript(scriptId)
        setScripts(toScriptListItems(upsertCachedScript(loaded)))
        setCurrentScript(toScriptListItem(loaded))
        setCode(loaded.code)
        onOpenStudio?.()
      } catch (err) {
        setGlobalError(err instanceof Error ? err.message : 'Failed to open strategy')
      } finally {
        setIsOpeningStudio(false)
      }
    },
    [onOpenStudio, setCode, setCurrentScript, setGlobalError, setScripts],
  )

  return (
    <main className="flex-1 overflow-hidden px-4 pb-4">
      <div className="grid h-full min-h-0 gap-4 xl:grid-cols-[360px_minmax(0,1fr)]">
        <StrategyLabListPanel
          currentScriptAvailable={Boolean(currentScript)}
          scriptIdsCount={scriptIds.length}
          selectedScriptId={selectedScriptId}
          trackedScripts={trackedScripts}
          onAddClick={() => setIsAddModalOpen(true)}
          onAddCurrentScript={addCurrentScript}
          onOpenScan={onOpenScan}
          onOpenBots={onOpenBots}
          onOpenStudio={(scriptId) => void openScriptInStudio(scriptId)}
          onRemoveScript={removeScript}
          onSelectScript={selectScript}
        />

        <div className="flex min-h-0 flex-col gap-4 overflow-hidden">
          <ControlObserverPanel />
          <StrategyLabDetailPanel
            selectedScript={selectedScript}
            isOpeningStudio={isOpeningStudio}
            onAddClick={() => setIsAddModalOpen(true)}
            onOpenScan={onOpenScan}
            onOpenBots={onOpenBots}
            onOpenStudio={(scriptId) => void openScriptInStudio(scriptId)}
          />
        </div>
      </div>

      <ScriptSearchModal
        open={isAddModalOpen}
        scripts={scripts}
        activeScriptId={selectedScriptId}
        onSelect={(scriptId, script) => {
          addScript(scriptId, {
            id: scriptId,
            name: script?.name ?? 'Strategy',
            kind: script?.kind ?? 'strategy',
            isPublic: script?.isPublic,
            is_public: script?.is_public,
          })
          setIsAddModalOpen(false)
        }}
        onClose={() => setIsAddModalOpen(false)}
        onOpenLibrary={onOpenLibrary}
        title="Add strategy"
        allowedKinds={STRATEGY_SEARCH_KINDS}
        defaultKindFilter="strategy"
      />
    </main>
  )
}
