import { useCallback, useEffect, useMemo, useState } from 'react'
import { Bot, Code2, Gauge, Microscope, Plus, RefreshCw, Trash2 } from 'lucide-react'
import { shallow } from 'zustand/shallow'
import { api, type StrategyControlSnapshot } from '../../lib/api'
import { cn } from '../../lib/cn'
import {
  loadScript,
  loadScriptsByIds,
  toScriptListItem,
  toScriptListItems,
  upsertCachedScript,
} from '../../lib/scriptCatalog'
import { readUserSettings, updateUserSettings } from '../../lib/userSettings'
import { useAppStore } from '../../store/appStore'
import ControlObserverPanel from '../ControlObserverPanel'
import ScriptSearchModal from '../ScriptSearchModal'
import StrategyControlCard from '../StrategyControlCard'
import Button from '../ui/Button'
import LabControlPlane from './lab/LabControlPlane'

type LabScript = {
  id: string
  name: string
  kind?: string | null
  isPublic?: boolean
  is_public?: boolean
}

type StrategyLabWorkspaceProps = {
  onOpenStudio?: () => void
  onOpenScan?: () => void
  onOpenBots?: () => void
  onOpenLibrary?: () => void
}

const initialLabSettings = readUserSettings().strategyLab

const stateToneClassName = (state?: string) => {
  if (state === 'ready' || state === 'running') {
    return 'border-[hsl(var(--tv-green)/0.30)] bg-[hsl(var(--tv-green)/0.10)] text-[hsl(var(--tv-green))]'
  }
  if (state === 'blocked' || state === 'stop_required') {
    return 'border-[hsl(var(--tv-red)/0.34)] bg-[hsl(var(--tv-red)/0.10)] text-destructive'
  }
  if (state === 'optimizing' || state === 'preparing') {
    return 'border-[hsl(var(--primary)/0.28)] bg-[hsl(var(--primary)/0.10)] text-[hsl(var(--primary)/0.94)]'
  }
  return 'border-[hsl(var(--tv-amber)/0.30)] bg-[hsl(var(--tv-amber)/0.10)] text-[hsl(var(--tv-amber))]'
}

const formatPercent = (value?: number | null) =>
  typeof value === 'number' && Number.isFinite(value) ? `${Math.round(value * 100)}%` : '-'

const persistLabState = (scriptIds: string[], selectedScriptId: string | null) => {
  updateUserSettings({
    strategyLab: {
      scriptIds,
      selectedScriptId,
    },
  })
}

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
        <aside className="shell-panel flex min-h-0 flex-col overflow-hidden rounded-lg">
          <div className="border-b border-border/70 px-4 py-4">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <Microscope size={16} className="text-[hsl(var(--primary)/0.92)]" />
                  <h2 className="text-sm font-semibold text-foreground">Lab list</h2>
                </div>
                <div className="mt-1 text-xs text-muted-foreground">
                  {scriptIds.length} strategies
                </div>
              </div>
              <Button size="xs" variant="primary" onClick={() => setIsAddModalOpen(true)}>
                <Plus size={13} />
                Add
              </Button>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button
                size="xs"
                variant="secondary"
                onClick={addCurrentScript}
                disabled={!currentScript}
              >
                <Code2 size={13} />
                Current
              </Button>
              <Button size="xs" variant="ghost" onClick={onOpenScan}>
                <Gauge size={13} />
                Scan
              </Button>
              <Button size="xs" variant="ghost" onClick={onOpenBots}>
                <Bot size={13} />
                Bots
              </Button>
            </div>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto p-3">
            {trackedScripts.length === 0 ? (
              <div className="flex min-h-[280px] items-center justify-center rounded-lg border border-dashed border-border/70 px-5 text-center">
                <div>
                  <div className="text-sm font-semibold text-foreground">No strategies</div>
                  <div className="mt-1 text-xs text-muted-foreground">Add a saved or library strategy.</div>
                  <Button
                    size="sm"
                    variant="secondary"
                    className="mt-4"
                    onClick={() => setIsAddModalOpen(true)}
                  >
                    <Plus size={14} />
                    Add strategy
                  </Button>
                </div>
              </div>
            ) : (
              <div className="space-y-2">
                {trackedScripts.map((script) => {
                  const active = script.id === selectedScriptId
                  return (
                    <div
                      key={script.id}
                      className={cn(
                        'rounded-lg border transition',
                        active
                          ? 'border-[hsl(var(--primary)/0.28)] bg-[hsl(var(--surface-soft)/0.62)]'
                          : 'border-border/65 bg-[hsl(var(--surface-soft)/0.16)] hover:bg-[hsl(var(--surface-soft)/0.28)]',
                      )}
                    >
                      <button
                        type="button"
                        onClick={() => selectScript(script.id)}
                        className="flex w-full items-start justify-between gap-3 px-3 py-3 text-left"
                      >
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-semibold text-foreground">
                            {script.name}
                          </span>
                          <StrategyLabStateBadge scriptId={script.id} />
                        </span>
                      </button>
                      <div className="flex items-center justify-between gap-2 border-t border-border/45 px-3 py-2">
                        <button
                          type="button"
                          onClick={() => void openScriptInStudio(script.id)}
                          className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground transition hover:text-foreground"
                        >
                          <Code2 size={12} />
                          Studio
                        </button>
                        <button
                          type="button"
                          onClick={() => removeScript(script.id)}
                          className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground transition hover:bg-[hsl(var(--tv-red)/0.12)] hover:text-destructive"
                          title="Remove"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        </aside>

        <div className="flex min-h-0 flex-col gap-4 overflow-hidden">
          <ControlObserverPanel />

          <section className="shell-panel min-h-0 flex-1 overflow-y-auto rounded-lg p-4">
            {selectedScript ? (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="section-kicker">Selected strategy</div>
                    <h2 className="mt-1 truncate text-xl font-semibold text-foreground">
                      {selectedScript.name}
                    </h2>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => void openScriptInStudio(selectedScript.id)}
                      disabled={isOpeningStudio}
                    >
                      {isOpeningStudio ? <RefreshCw size={14} className="animate-spin" /> : <Code2 size={14} />}
                      Studio
                    </Button>
                    <Button size="sm" variant="ghost" onClick={onOpenScan}>
                      <Gauge size={14} />
                      Scan
                    </Button>
                    <Button size="sm" variant="ghost" onClick={onOpenBots}>
                      <Bot size={14} />
                      Bots
                    </Button>
                  </div>
                </div>

                <StrategyControlCard
                  scriptId={selectedScript.id}
                  scriptName={selectedScript.name}
                  context="lab"
                  onOpenStudio={() => void openScriptInStudio(selectedScript.id)}
                  onOpenScan={onOpenScan}
                  onOpenBots={onOpenBots}
                />
                <LabControlPlane onOpenScan={onOpenScan} />
              </div>
            ) : (
              <div className="flex min-h-[420px] items-center justify-center text-center">
                <div>
                  <div className="text-lg font-semibold text-foreground">Lab is empty</div>
                  <div className="mt-2 text-sm text-muted-foreground">Add a strategy to inspect state.</div>
                  <Button
                    size="md"
                    variant="primary"
                    className="mt-5"
                    onClick={() => setIsAddModalOpen(true)}
                  >
                    <Plus size={15} />
                    Add strategy
                  </Button>
                </div>
              </div>
            )}
          </section>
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
      />
    </main>
  )
}

function StrategyLabStateBadge({ scriptId }: { scriptId: string }) {
  const [snapshot, setSnapshot] = useState<StrategyControlSnapshot | null>(null)
  const [error, setError] = useState(false)

  const load = useCallback(async () => {
    try {
      setSnapshot(await api.strategyControlStatus(scriptId))
      setError(false)
    } catch {
      setError(true)
    }
  }, [scriptId])

  useEffect(() => {
    void load()
    const timer = window.setInterval(() => {
      void load()
    }, 45_000)
    return () => window.clearInterval(timer)
  }, [load])

  if (error) {
    return (
      <span className="mt-2 inline-flex rounded-full border border-[hsl(var(--tv-red)/0.28)] bg-[hsl(var(--tv-red)/0.10)] px-2 py-0.5 text-[11px] text-destructive">
        unavailable
      </span>
    )
  }

  const state = snapshot?.decision.state
  return (
    <span
      className={cn(
        'mt-2 inline-flex max-w-full items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium',
        stateToneClassName(state),
      )}
    >
      <span className="truncate">{snapshot?.decision.label ?? 'checking'}</span>
      <span className="opacity-75">{formatPercent(snapshot?.passport.trust_score)}</span>
    </span>
  )
}
