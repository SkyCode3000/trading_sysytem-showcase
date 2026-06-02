import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Globe2,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
} from 'lucide-react'
import { shallow } from 'zustand/shallow'
import { useI18n } from '../../i18n'
import { api, type StrategyControlSnapshot } from '../../lib/api'
import { permissionDeniedMessage } from '../../lib/errorMessages'
import { appPermissions, hasPermission } from '../../lib/permissions'
import { useGlobalErrorBridge } from '../../lib/useGlobalErrorBridge'
import { canAccessWorkspace } from '../../lib/workspaceAccess'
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
import StrategyPassportArtifactModal from './strategyHub/StrategyPassportArtifactModal'
import {
  PASSPORT_STATUS_LIMIT,
  STRATEGY_LIMIT,
  mergeStrategyScriptLists,
  normalizeCachedScript,
  scriptMatchesQuery,
  summarizeHub,
} from './strategyHub/strategyHubModel'
import {
  runStrategyCertificationCheck,
  type SmartRunDepth,
  type SmartRunStage,
  type SmartRunStatus,
  type SmartRunTimelineItem,
  type SmartRunUpdate,
} from './strategyHub/strategyCertificationRun'
import {
  persistWorkspaceSmartRuns,
  readWorkspaceSmartRuns,
} from './strategyHub/strategyWorkspaceSettings'
import { useAuthStore } from '../../store/authStore'

const STRATEGY_MODAL_KINDS = ['strategy'] as const
type SmartRunState = {
  status: SmartRunStatus
  depth?: SmartRunDepth
  stage?: SmartRunStage | string
  label?: string
  message?: string
  detail?: string
  error?: string
  progress?: number
  runId?: string | null
  timeline?: SmartRunTimelineItem[]
  marketFitAttempted?: boolean
  updatedAt?: number
}

type StrategyHubWorkspaceProps = {
  selectedScriptId?: string | null
  onOpenStrategy: (scriptId: string) => void
  onOpenStudio: (scriptId: string) => void
  onOpenScan: (scriptId: string) => void
  onOpenBots: (scriptId: string) => void
  onOpenLibrary: () => void
  onDeletedActiveStrategy: () => void
}

export default function StrategyHubWorkspace({
  selectedScriptId,
  onOpenStrategy,
  onOpenStudio,
  onOpenScan,
  onOpenBots,
  onOpenLibrary,
  onDeletedActiveStrategy,
}: StrategyHubWorkspaceProps) {
  const { t } = useI18n()
  const { cachedScripts, setScripts } = useAppStore(
    (state) => ({
      cachedScripts: state.scripts,
      setScripts: state.setScripts,
    }),
    shallow,
  )
  const user = useAuthStore((state) => state.user)
  const viewer = useMemo(
    () => (user ? { isAdmin: user.isAdmin, permissions: user.permissions } : null),
    [user],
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
  const [passportArtifactScript, setPassportArtifactScript] =
    useState<SavedScriptListItem | null>(null)
  const [isLoading, setIsLoading] = useState(false)
  const [isRefreshingStatus, setIsRefreshingStatus] = useState(false)
  const [deletingScriptIds, setDeletingScriptIds] = useState<Set<string>>(() => new Set())
  const [error, setError] = useState<string | null>(null)
  const [smartRuns, setSmartRuns] = useState<Record<string, SmartRunState>>(() =>
    readWorkspaceSmartRuns() as Record<string, SmartRunState>,
  )
  const resumedSmartRunIdsRef = useRef(new Set<string>())
  const workspaceScripts = scripts
  const canOpenStudio = canAccessWorkspace(viewer, 'studio')
  const canOpenScan = canAccessWorkspace(viewer, 'scan')
  const canCreateBot = canAccessWorkspace(viewer, 'bots') && hasPermission(viewer, appPermissions.bot.write)
  const canDeleteStrategy = hasPermission(viewer, appPermissions.strategy.delete)
  const canOpenLibraryWorkspace = canAccessWorkspace(viewer, 'library')
  const canRunSmartCheck = hasPermission(viewer, appPermissions.strategy.certify)

  useGlobalErrorBridge(error, () => setError(null))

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

  const cachedStrategyScripts = useMemo(
    () =>
      cachedScripts
        .filter((script) => script.kind === 'strategy')
        .map(normalizeCachedScript),
    [cachedScripts],
  )

  useEffect(() => {
    const merged = mergeStrategyScriptLists(scripts, cachedStrategyScripts)
    if (merged === scripts) return

    setLocalScripts(merged)
    void loadStatuses(merged)
  }, [cachedStrategyScripts, loadStatuses, scripts])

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
      setLocalScripts(nextScripts)
      setScripts(nextScripts)
      await loadStatuses(nextScripts)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load strategy workspace')
    } finally {
      setIsLoading(false)
    }
  }, [loadStatuses, selectedScriptId, setScripts])

  useEffect(() => {
    void loadWorkspace()
  }, [loadWorkspace])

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
    async (
      scriptId: string,
      options: {
        depth?: SmartRunDepth
        force?: boolean
        importRun?: boolean
        resume?: boolean
        marketFitAttempted?: boolean
      } = {},
    ) => {
      if (!canRunSmartCheck) {
        setError(permissionDeniedMessage(appPermissions.strategy.certify))
        return
      }
      const depth = options.depth ?? 'deep'
      resumedSmartRunIdsRef.current.add(scriptId)
      const writeSmartRun = (patch: Partial<SmartRunState>) => {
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
        depth,
        stage: 'opening',
        label: options.resume
          ? 'Resuming'
          : options.importRun
            ? 'Import passport'
            : depth === 'deep'
              ? 'Full check'
              : 'Starting',
        message: options.resume
          ? 'Restoring strategy check after page refresh...'
          : options.importRun
            ? 'Import completed. Building passport and launching the automatic deep scan...'
            : depth === 'deep'
              ? 'Starting automatic full strategy check...'
              : 'Starting automatic strategy check...',
        progress: 0.03,
        marketFitAttempted: options.marketFitAttempted ?? false,
      })
      try {
        const result = await runStrategyCertificationCheck(
          scriptId,
          {
            onUpdate: (update: SmartRunUpdate) => {
              writeSmartRun({
                status: update.status ?? 'running',
                stage: update.stage,
                label: update.label,
                message: update.message,
                detail: update.detail,
                progress: update.progress,
                runId: update.runId,
                timeline: update.timeline,
                ...(update.marketFitAttempted === undefined
                  ? {}
                  : { marketFitAttempted: update.marketFitAttempted }),
                error: undefined,
              })

              const snapshot = update.snapshot
              if (snapshot) {
                setSnapshots((current) => ({ ...current, [scriptId]: snapshot }))
              }
            },
          },
          {
            depth,
            force: options.force,
            marketFitAttempted: options.marketFitAttempted,
            resume: options.resume,
          },
        )
        setSnapshots((current) => ({ ...current, [scriptId]: result.snapshot }))
        writeSmartRun({
          status: result.status,
          stage: result.stage,
          label: result.label,
          message: result.message,
          detail: result.detail ?? result.snapshot.decision.reason,
          progress: result.progress,
          runId: result.runId,
          timeline: result.timeline,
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
    [canRunSmartCheck],
  )

  useEffect(() => {
    for (const script of workspaceScripts) {
      if (!canRunSmartCheck) continue
      const state = smartRuns[script.id]
      if (state?.status !== 'running') continue
      if (resumedSmartRunIdsRef.current.has(script.id)) continue
      resumedSmartRunIdsRef.current.add(script.id)
      void handleSmartRun(script.id, {
        depth: state.depth === 'market_fit' ? 'market_fit' : 'deep',
        marketFitAttempted: state.marketFitAttempted ?? false,
        resume: true,
      })
    }
  }, [canRunSmartCheck, handleSmartRun, smartRuns, workspaceScripts])

  const deleteFromWorkspace = useCallback(
    async (script: SavedScriptListItem) => {
      if (!canDeleteStrategy) {
        setError(permissionDeniedMessage(appPermissions.strategy.delete))
        return
      }
      const confirmed = window.confirm(
        t('strategyHub.deleteConfirm', { name: script.name }),
      )
      if (!confirmed) return

      setError(null)
      setDeletingScriptIds((current) => new Set(current).add(script.id))
      try {
        await api.deleteScript(script.id)
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to delete workspace strategy')
        return
      } finally {
        setDeletingScriptIds((current) => {
          const next = new Set(current)
          next.delete(script.id)
          return next
        })
      }

      const nextScripts = scripts.filter((item) => item.id !== script.id)
      setLocalScripts(nextScripts)
      setScripts(nextScripts)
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
      if (selectedScriptId === script.id) {
        onDeletedActiveStrategy()
      }
      if (passportArtifactScript?.id === script.id) {
        setPassportArtifactScript(null)
      }
    },
    [
      canDeleteStrategy,
      onDeletedActiveStrategy,
      passportArtifactScript?.id,
      scripts,
      selectedScriptId,
      setScripts,
      t,
    ],
  )

  return (
    <main className="flex-1 overflow-hidden px-3 pb-3 sm:px-4 sm:pb-4">
      <div className="flex h-full min-h-0 flex-col gap-4">
        <section className="shell-panel rounded-lg px-4 py-4">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <ShieldCheck size={17} className="text-[hsl(var(--primary)/0.92)]" />
                <h2 className="text-base font-semibold text-foreground">
                  {t('strategyHub.title')}
                </h2>
              </div>
              <div className="mt-1 text-xs text-muted-foreground">
                {t('strategyHub.count', {
                  shown: visibleScripts.length,
                  total: workspaceScripts.length,
                })}
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" onClick={() => void loadWorkspace()} disabled={isLoading || isRefreshingStatus}>
                <RefreshCw
                  size={14}
                  className={isLoading || isRefreshingStatus ? 'animate-spin' : undefined}
                />
                {t('common.refresh')}
              </Button>
              <Button
                size="sm"
                variant="primary"
                onClick={() => {
                  if (canOpenLibraryWorkspace) {
                    onOpenLibrary()
                  } else {
                    setIsOpenStrategyModalOpen(true)
                  }
                }}
              >
                <Globe2 size={14} />
                {canOpenLibraryWorkspace
                  ? t('strategyHub.importStrategy')
                  : t('strategyHub.openStrategy')}
              </Button>
            </div>
          </div>

          <div className="mt-4 grid gap-2 min-[520px]:grid-cols-2 xl:grid-cols-4">
            <HubStat label={t('strategyHub.ready')} value={summary.ready} tone="good" />
            <HubStat label={t('strategyHub.blocked')} value={summary.blocked} tone={summary.blocked > 0 ? 'bad' : 'neutral'} />
            <HubStat label={t('strategyHub.activeScans')} value={summary.activeScans} tone={summary.activeScans > 0 ? 'running' : 'neutral'} />
            <HubStat label={t('strategyHub.liveBots')} value={summary.runningBots} tone={summary.runningBots > 0 ? 'good' : 'neutral'} />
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
                placeholder={t('strategyHub.searchPlaceholder')}
                className="pl-9"
              />
            </div>
          </div>
        </section>

        <section className="min-h-0 flex-1 overflow-y-auto">
          {isLoading && scripts.length === 0 ? (
            <div className="shell-panel flex min-h-[360px] items-center justify-center rounded-lg text-sm text-muted-foreground">
              {t('strategyHub.loading')}
            </div>
          ) : visibleScripts.length === 0 ? (
            <div className="shell-panel flex min-h-[420px] items-center justify-center rounded-lg px-6 text-center">
              <div>
                <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.34)] text-[hsl(var(--primary)/0.92)]">
                  <Sparkles size={20} />
                </div>
                <div className="text-lg font-semibold text-foreground">
                  {scripts.length === 0
                    ? t('strategyHub.noStrategiesYet')
                    : workspaceScripts.length === 0
                      ? t('strategyHub.noStrategiesWorkspace')
                      : t('strategyHub.noMatchingStrategies')}
                </div>
                <div className="mt-5 flex flex-wrap justify-center gap-2">
                  <Button
                    size="md"
                    variant="primary"
                    onClick={() => {
                      if (canOpenLibraryWorkspace) {
                        onOpenLibrary()
                      } else {
                        setIsOpenStrategyModalOpen(true)
                      }
                    }}
                  >
                    <Globe2 size={15} />
                    {canOpenLibraryWorkspace
                      ? t('strategyHub.importStrategy')
                      : t('strategyHub.openStrategy')}
                  </Button>
                </div>
              </div>
            </div>
          ) : (
            <div
              className="grid gap-4 pb-1"
              style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 320px), 1fr))' }}
            >
              {visibleScripts.map((script) => (
                <PassportListCard
                  key={script.id}
                  active={script.id === activeScriptId}
                  error={snapshotErrors[script.id]}
                  onOpen={() => onOpenStrategy(script.id)}
                  onOpenBots={() => onOpenBots(script.id)}
                  onOpenPassport={() => setPassportArtifactScript(script)}
                  onOpenScan={() => onOpenScan(script.id)}
                  onOpenStudio={() => onOpenStudio(script.id)}
                  onRemoveFromWorkspace={() => void deleteFromWorkspace(script)}
                  onSmartRun={() =>
                    void handleSmartRun(script.id, {
                      depth: 'deep',
                      force: ['done', 'error'].includes(smartRuns[script.id]?.status ?? ''),
                      marketFitAttempted: smartRuns[script.id]?.marketFitAttempted ?? false,
                    })
                  }
                  canCreateBot={canCreateBot}
                  canDelete={canDeleteStrategy}
                  canOpenScan={canOpenScan}
                  canOpenStudio={canOpenStudio}
                  canRunSmartCheck={canRunSmartCheck}
                  isRemovingFromWorkspace={deletingScriptIds.has(script.id)}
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
                          timeline: smartRuns[script.id].timeline,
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
        onSelect={(scriptId, _script, meta) => {
          setIsOpenStrategyModalOpen(false)
          onOpenStrategy(scriptId)
          void loadWorkspace()
          if (meta?.importedFromLibrary) {
            void handleSmartRun(scriptId, { depth: 'deep', importRun: true })
          }
        }}
        onClose={() => setIsOpenStrategyModalOpen(false)}
        onOpenLibrary={canOpenLibraryWorkspace ? onOpenLibrary : undefined}
        allowLibrary={false}
        title={t('strategyHub.openStrategy')}
        allowedKinds={STRATEGY_MODAL_KINDS}
        defaultKindFilter="strategy"
      />
      <StrategyPassportArtifactModal
        open={Boolean(passportArtifactScript)}
        scriptId={passportArtifactScript?.id ?? null}
        scriptName={passportArtifactScript?.name ?? null}
        onClose={() => setPassportArtifactScript(null)}
      />
    </main>
  )
}
