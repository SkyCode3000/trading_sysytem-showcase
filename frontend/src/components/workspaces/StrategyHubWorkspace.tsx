import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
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
import StrategyPassportArtifactModal from './strategyHub/StrategyPassportArtifactModal'
import { StrategyHubWorkspaceHeaderSection } from './strategyHub/StrategyHubWorkspaceHeaderSection'
import { StrategyHubWorkspaceListSection } from './strategyHub/StrategyHubWorkspaceListSection'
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

  const openStrategyImport = useCallback(() => {
    if (canOpenLibraryWorkspace) {
      onOpenLibrary()
      return
    }
    setIsOpenStrategyModalOpen(true)
  }, [canOpenLibraryWorkspace, onOpenLibrary])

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
        <StrategyHubWorkspaceHeaderSection
          canOpenLibraryWorkspace={canOpenLibraryWorkspace}
          isLoading={isLoading}
          isRefreshingStatus={isRefreshingStatus}
          onImportStrategy={openStrategyImport}
          onQueryChange={setQuery}
          onRefresh={() => void loadWorkspace()}
          query={query}
          shownCount={visibleScripts.length}
          summary={summary}
          totalCount={workspaceScripts.length}
        />

        <StrategyHubWorkspaceListSection
          activeScriptId={activeScriptId}
          canCreateBot={canCreateBot}
          canDeleteStrategy={canDeleteStrategy}
          canOpenLibraryWorkspace={canOpenLibraryWorkspace}
          canOpenScan={canOpenScan}
          canOpenStudio={canOpenStudio}
          canRunSmartCheck={canRunSmartCheck}
          deletingScriptIds={deletingScriptIds}
          isLoading={isLoading}
          onDeleteScript={(script) => void deleteFromWorkspace(script)}
          onImportStrategy={openStrategyImport}
          onOpenBots={onOpenBots}
          onOpenPassport={setPassportArtifactScript}
          onOpenScan={onOpenScan}
          onOpenStrategy={onOpenStrategy}
          onOpenStudio={onOpenStudio}
          onRunSmartCheck={(scriptId, options) =>
            void handleSmartRun(scriptId, {
              depth: 'deep',
              force: options.force,
              marketFitAttempted: options.marketFitAttempted,
            })
          }
          scripts={scripts}
          snapshotErrors={snapshotErrors}
          snapshots={snapshots}
          smartRuns={smartRuns}
          visibleScripts={visibleScripts}
          workspaceScriptCount={workspaceScripts.length}
        />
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
