import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Globe2,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
} from 'lucide-react'
import { shallow } from 'zustand/shallow'
import { api, type StrategyControlSnapshot } from '../../lib/api'
import {
  loadScripts,
  loadScriptsByIds,
  toScriptListItems,
  type SavedScriptListItem,
} from '../../lib/scriptCatalog'
import { useAppStore } from '../../store/appStore'
import ScriptSearchModal from '../ScriptSearchModal'
import Button from '../ui/Button'
import Input from '../ui/Input'
import {
  HubStat,
  PassportListCard,
} from './strategyHub/StrategyHubCards'
import {
  PASSPORT_STATUS_LIMIT,
  STRATEGY_LIMIT,
  normalizeCachedScript,
  scriptMatchesQuery,
  summarizeHub,
} from './strategyHub/strategyHubModel'
import {
  runStrategySmartCheck,
  type SmartRunStage,
  type SmartRunStatus,
  type SmartRunUpdate,
} from './strategyHub/strategySmartRun'
import {
  loadProfileRemovedWorkspaceScriptIds,
  persistLocalRemovedWorkspaceScriptIds,
  persistRemovedWorkspaceScriptIds,
  persistWorkspaceSmartRuns,
  readRemovedWorkspaceScriptIds,
  readWorkspaceSmartRuns,
  uniqueScriptIds,
} from './strategyHub/strategyWorkspaceSettings'

const STRATEGY_MODAL_KINDS = ['strategy'] as const
type SmartRunState = {
  status: SmartRunStatus
  stage?: SmartRunStage | string
  label?: string
  message?: string
  detail?: string
  error?: string
  progress?: number
  runId?: string | null
  updatedAt?: number
}

type StrategyHubWorkspaceProps = {
  selectedScriptId?: string | null
  onOpenStrategy: (scriptId: string) => void
  onOpenStudio: (scriptId: string) => void
  onOpenScan: (scriptId: string) => void
  onOpenBots: (scriptId: string) => void
  onOpenLibrary: () => void
}

export default function StrategyHubWorkspace({
  selectedScriptId,
  onOpenStrategy,
  onOpenStudio,
  onOpenScan,
  onOpenBots,
  onOpenLibrary,
}: StrategyHubWorkspaceProps) {
  const { cachedScripts, setScripts } = useAppStore(
    (state) => ({
      cachedScripts: state.scripts,
      setScripts: state.setScripts,
    }),
    shallow,
  )
  const [removedScriptIds, setRemovedScriptIds] = useState<string[]>(() =>
    readRemovedWorkspaceScriptIds(),
  )
  const [scripts, setLocalScripts] = useState<SavedScriptListItem[]>(() =>
    cachedScripts
      .filter((script) => script.kind === 'strategy')
      .map(normalizeCachedScript),
  )
  const [snapshots, setSnapshots] = useState<Record<string, StrategyControlSnapshot>>({})
  const [snapshotErrors, setSnapshotErrors] = useState<Record<string, string>>({})
  const [query, setQuery] = useState('')
  const [isOpenStrategyModalOpen, setIsOpenStrategyModalOpen] = useState(false)
  const [isLoading, setIsLoading] = useState(false)
  const [isRefreshingStatus, setIsRefreshingStatus] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [smartRuns, setSmartRuns] = useState<Record<string, SmartRunState>>(() =>
    readWorkspaceSmartRuns() as Record<string, SmartRunState>,
  )
  const resumedSmartRunIdsRef = useRef(new Set<string>())
  const removedScriptIdSet = useMemo(() => new Set(removedScriptIds), [removedScriptIds])
  const workspaceScripts = useMemo(
    () => scripts.filter((script) => !removedScriptIdSet.has(script.id)),
    [removedScriptIdSet, scripts],
  )
  const removedWorkspaceCount = scripts.length - workspaceScripts.length

  const loadStatuses = useCallback(
    async (items: SavedScriptListItem[]) => {
      const ids = Array.from(
        new Set([
          ...(selectedScriptId ? [selectedScriptId] : []),
          ...items.map((script) => script.id),
        ]),
      ).slice(0, PASSPORT_STATUS_LIMIT)
      if (ids.length === 0) {
        setSnapshots({})
        setSnapshotErrors({})
        return
      }

      setIsRefreshingStatus(true)
      try {
        const response = await api.strategyControlStatusBatch({ script_ids: ids })
        const nextSnapshots: Record<string, StrategyControlSnapshot> = {}
        const nextErrors: Record<string, string> = {}
        for (const item of response.items) {
          if (item.snapshot) {
            nextSnapshots[item.script_id] = item.snapshot
          } else if (item.error) {
            nextErrors[item.script_id] = item.error
          }
        }
        setSnapshots(nextSnapshots)
        setSnapshotErrors(nextErrors)
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load strategy passports')
      } finally {
        setIsRefreshingStatus(false)
      }
    },
    [selectedScriptId],
  )

  const loadWorkspace = useCallback(async () => {
    setIsLoading(true)
    setError(null)
    try {
      const loaded = await loadScripts({
        kind: 'strategy',
        limit: STRATEGY_LIMIT,
        maxAgeMs: 30_000,
        scope: 'my',
      })
      const restored =
        selectedScriptId && !loaded.some((script) => script.id === selectedScriptId)
          ? await loadScriptsByIds([selectedScriptId]).catch(() => [])
          : []
      const merged = [
        ...restored,
        ...loaded.filter(
          (script) => !restored.some((restoredScript) => restoredScript.id === script.id),
        ),
      ]
      const nextScripts = toScriptListItems(merged)
      const nextWorkspaceScripts = nextScripts.filter(
        (script) => !removedScriptIds.includes(script.id),
      )
      setLocalScripts(nextScripts)
      setScripts(nextWorkspaceScripts)
      await loadStatuses(nextWorkspaceScripts)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load strategy workspace')
    } finally {
      setIsLoading(false)
    }
  }, [loadStatuses, removedScriptIds, selectedScriptId, setScripts])

  useEffect(() => {
    void loadWorkspace()
  }, [loadWorkspace])

  useEffect(() => {
    let cancelled = false
    void loadProfileRemovedWorkspaceScriptIds()
      .then((profileRemovedIds) => {
        if (cancelled) return
        if (profileRemovedIds.length === 0) return
        setRemovedScriptIds((current) => {
          const next = uniqueScriptIds([...current, ...profileRemovedIds])
          if (next.length === current.length && next.every((id, index) => id === current[index])) {
            return current
          }
          persistLocalRemovedWorkspaceScriptIds(next)
          return next
        })
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [])

  const normalizedQuery = query.trim().toLowerCase()
  const visibleScripts = useMemo(
    () => workspaceScripts.filter((script) => scriptMatchesQuery(script, normalizedQuery)),
    [normalizedQuery, workspaceScripts],
  )
  const selectedScript = scripts.find((script) => script.id === selectedScriptId) ?? null
  const activeScriptId = selectedScript?.id ?? selectedScriptId ?? null
  const loadedSnapshots = useMemo(
    () =>
      workspaceScripts
        .map((script) => snapshots[script.id])
        .filter((snapshot): snapshot is StrategyControlSnapshot => Boolean(snapshot)),
    [snapshots, workspaceScripts],
  )
  const summary = useMemo(() => summarizeHub(loadedSnapshots), [loadedSnapshots])

  const handleSmartRun = useCallback(
    async (scriptId: string, options: { resume?: boolean } = {}) => {
      const writeSmartRun = (patch: SmartRunState) => {
        setSmartRuns((current) => {
          const next = {
            ...current,
            [scriptId]: {
              ...current[scriptId],
              ...patch,
              updatedAt: Date.now(),
            },
          }
          persistWorkspaceSmartRuns(next)
          return next
        })
      }

      writeSmartRun({
        status: 'running',
        stage: 'opening',
        label: options.resume ? 'Resuming' : 'Starting',
        message: options.resume ? 'Restoring smart check after page refresh...' : 'Starting smart check...',
        progress: 0.03,
      })
      try {
        const result = await runStrategySmartCheck(scriptId, {
          onUpdate: (update: SmartRunUpdate) => {
            writeSmartRun({
              status: update.status ?? 'running',
              stage: update.stage,
              label: update.label,
              message: update.message,
              detail: update.detail,
              progress: update.progress,
              runId: update.runId,
              error: undefined,
            })

            const snapshot = update.snapshot
            if (snapshot) {
              setSnapshots((current) => ({ ...current, [scriptId]: snapshot }))
            }
          },
        })
        setSnapshots((current) => ({ ...current, [scriptId]: result.snapshot }))
        writeSmartRun({
          status: 'done',
          stage: result.stage,
          label: result.label,
          message: result.message,
          detail: result.snapshot.decision.reason,
          progress: result.progress,
          error: undefined,
        })
      } catch (err) {
        writeSmartRun({
          status: 'error',
          stage: 'error',
          label: 'Error',
          error: err instanceof Error ? err.message : 'Smart check failed',
          progress: 1,
        })
      }
    },
    [],
  )

  useEffect(() => {
    for (const script of workspaceScripts) {
      const state = smartRuns[script.id]
      if (state?.status !== 'running') continue
      if (resumedSmartRunIdsRef.current.has(script.id)) continue
      resumedSmartRunIdsRef.current.add(script.id)
      void handleSmartRun(script.id, { resume: true })
    }
  }, [handleSmartRun, smartRuns, workspaceScripts])

  const removeFromWorkspace = useCallback(
    (script: SavedScriptListItem) => {
      const confirmed = window.confirm(
        `Remove "${script.name}" from this workspace? The saved script will stay in storage.`,
      )
      if (!confirmed) return

      setRemovedScriptIds((current) => {
        if (current.includes(script.id)) return current
        const next = [...current, script.id]
        persistRemovedWorkspaceScriptIds(next)
        const nextRemoved = new Set(next)
        const nextWorkspaceScripts = scripts.filter((item) => !nextRemoved.has(item.id))
        setScripts(nextWorkspaceScripts)
        return next
      })
      setSnapshots((current) => {
        const next = { ...current }
        delete next[script.id]
        return next
      })
      setSnapshotErrors((current) => {
        const next = { ...current }
        delete next[script.id]
        return next
      })
      setSmartRuns((current) => {
        const next = { ...current }
        delete next[script.id]
        persistWorkspaceSmartRuns(next)
        return next
      })
    },
    [scripts, setScripts],
  )

  const restoreRemovedStrategies = useCallback(() => {
    setRemovedScriptIds([])
    persistRemovedWorkspaceScriptIds([])
    setScripts(scripts)
    void loadStatuses(scripts)
  }, [loadStatuses, scripts, setScripts])

  return (
    <main className="flex-1 overflow-hidden px-4 pb-4">
      <div className="flex h-full min-h-0 flex-col gap-4">
        <section className="shell-panel rounded-lg px-4 py-4">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <ShieldCheck size={17} className="text-[hsl(var(--primary)/0.92)]" />
                <h2 className="text-base font-semibold text-foreground">Strategy passports</h2>
              </div>
              <div className="mt-1 text-xs text-muted-foreground">
                {visibleScripts.length} shown / {workspaceScripts.length} workspace strategies
                {removedWorkspaceCount > 0 ? ` / ${removedWorkspaceCount} removed` : ''}
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              {removedWorkspaceCount > 0 ? (
                <Button size="sm" variant="subtle" onClick={restoreRemovedStrategies}>
                  Restore removed
                </Button>
              ) : null}
              <Button size="sm" variant="secondary" onClick={() => void loadWorkspace()} disabled={isLoading || isRefreshingStatus}>
                <RefreshCw
                  size={14}
                  className={isLoading || isRefreshingStatus ? 'animate-spin' : undefined}
                />
                Refresh
              </Button>
              <Button size="sm" variant="primary" onClick={() => setIsOpenStrategyModalOpen(true)}>
                <Globe2 size={14} />
                Import strategy
              </Button>
            </div>
          </div>

          <div className="mt-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
            <HubStat label="Ready" value={summary.ready} tone="good" />
            <HubStat label="Blocked" value={summary.blocked} tone={summary.blocked > 0 ? 'bad' : 'neutral'} />
            <HubStat label="Active scans" value={summary.activeScans} tone={summary.activeScans > 0 ? 'running' : 'neutral'} />
            <HubStat label="Live bots" value={summary.runningBots} tone={summary.runningBots > 0 ? 'good' : 'neutral'} />
          </div>

          <div className="mt-4 flex items-center gap-2">
            <div className="relative min-w-0 flex-1">
              <Search
                size={14}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
              />
              <Input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search strategies"
                className="pl-9"
              />
            </div>
          </div>
        </section>

        {error ? (
          <div className="rounded-lg border border-[hsl(var(--tv-red)/0.28)] bg-[hsl(var(--tv-red)/0.10)] px-4 py-3 text-xs text-destructive">
            {error}
          </div>
        ) : null}

        <section className="min-h-0 flex-1 overflow-y-auto">
          {isLoading && scripts.length === 0 ? (
            <div className="shell-panel flex min-h-[360px] items-center justify-center rounded-lg text-sm text-muted-foreground">
              Loading strategies...
            </div>
          ) : visibleScripts.length === 0 ? (
            <div className="shell-panel flex min-h-[420px] items-center justify-center rounded-lg px-6 text-center">
              <div>
                <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.34)] text-[hsl(var(--primary)/0.92)]">
                  <Sparkles size={20} />
                </div>
                <div className="text-lg font-semibold text-foreground">
                  {scripts.length === 0
                    ? 'No strategies yet'
                    : workspaceScripts.length === 0
                      ? 'No strategies in workspace'
                      : 'No matching strategies'}
                </div>
                <div className="mt-5 flex flex-wrap justify-center gap-2">
                  {removedWorkspaceCount > 0 ? (
                    <Button size="md" variant="secondary" onClick={restoreRemovedStrategies}>
                      Restore removed
                    </Button>
                  ) : null}
                  <Button
                    size="md"
                    variant="primary"
                    onClick={() => setIsOpenStrategyModalOpen(true)}
                  >
                    <Globe2 size={15} />
                    Open strategy
                  </Button>
                </div>
              </div>
            </div>
          ) : (
            <div
              className="grid justify-start gap-4 pb-1"
              style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 360px), 420px))' }}
            >
              {visibleScripts.map((script) => (
                <PassportListCard
                  key={script.id}
                  active={script.id === activeScriptId}
                  error={snapshotErrors[script.id]}
                  onOpen={() => onOpenStrategy(script.id)}
                  onOpenBots={() => onOpenBots(script.id)}
                  onOpenScan={() => onOpenScan(script.id)}
                  onOpenStudio={() => onOpenStudio(script.id)}
                  onRemoveFromWorkspace={() => removeFromWorkspace(script)}
                  onSmartRun={() => void handleSmartRun(script.id)}
                  script={script}
                  smartRun={
                    smartRuns[script.id]
                      ? {
                          isRunning: smartRuns[script.id].status === 'running',
                          status: smartRuns[script.id].status,
                          label: smartRuns[script.id].label,
                          message: smartRuns[script.id].message,
                          detail: smartRuns[script.id].detail,
                          error: smartRuns[script.id].error,
                          progress: smartRuns[script.id].progress,
                        }
                      : undefined
                  }
                  snapshot={snapshots[script.id]}
                />
              ))}
            </div>
          )}
        </section>
      </div>

      <ScriptSearchModal
        open={isOpenStrategyModalOpen}
        scripts={scripts}
        activeScriptId={activeScriptId}
        onSelect={(scriptId) => {
          if (removedScriptIdSet.has(scriptId)) {
            setRemovedScriptIds((current) => {
              const next = current.filter((id) => id !== scriptId)
              persistRemovedWorkspaceScriptIds(next)
              return next
            })
          }
          setIsOpenStrategyModalOpen(false)
          onOpenStrategy(scriptId)
          void loadWorkspace()
        }}
        onClose={() => setIsOpenStrategyModalOpen(false)}
        onOpenLibrary={onOpenLibrary}
        title="Open strategy"
        allowedKinds={STRATEGY_MODAL_KINDS}
        defaultKindFilter="strategy"
      />
    </main>
  )
}
