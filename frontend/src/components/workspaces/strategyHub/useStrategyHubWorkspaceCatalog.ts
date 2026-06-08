import { useCallback, useEffect, useMemo, useState } from 'react'
import { api, type StrategyControlSnapshot } from '../../../lib/api'
import {
  loadScripts,
  loadScriptsByIds,
  toScriptListItems,
  type SavedScriptListItem,
} from '../../../lib/scriptCatalog'
import type { SavedScript } from '../../../store/appStore'
import {
  PASSPORT_STATUS_LIMIT,
  STRATEGY_LIMIT,
  mergeStrategyScriptLists,
  normalizeCachedScript,
  scriptMatchesQuery,
  summarizeHub,
} from './strategyHubModel'

type StrategyHubWorkspaceCatalogOptions = {
  cachedScripts: SavedScript[]
  selectedScriptId?: string | null
  setError: (error: string | null) => void
  setScripts: (scripts: SavedScript[]) => void
}

export function useStrategyHubWorkspaceCatalog({
  cachedScripts,
  selectedScriptId,
  setError,
  setScripts: setCachedScripts,
}: StrategyHubWorkspaceCatalogOptions) {
  const [scripts, setWorkspaceScripts] = useState<SavedScriptListItem[]>(() =>
    cachedScripts
      .filter((script) => script.kind === 'strategy')
      .map(normalizeCachedScript),
  )
  const [snapshots, setSnapshots] = useState<Record<string, StrategyControlSnapshot>>({})
  const [snapshotErrors, setSnapshotErrors] = useState<Record<string, string>>({})
  const [query, setQuery] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [isRefreshingStatus, setIsRefreshingStatus] = useState(false)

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
    [selectedScriptId, setError],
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

    setWorkspaceScripts(merged)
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
      setWorkspaceScripts(nextScripts)
      setCachedScripts(nextScripts)
      await loadStatuses(nextScripts)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load strategy workspace')
    } finally {
      setIsLoading(false)
    }
  }, [loadStatuses, selectedScriptId, setCachedScripts, setError])

  useEffect(() => {
    void loadWorkspace()
  }, [loadWorkspace])

  const workspaceScripts = scripts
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

  return {
    activeScriptId,
    isLoading,
    isRefreshingStatus,
    loadWorkspace,
    query,
    scripts,
    setQuery,
    setSnapshotErrors,
    setSnapshots,
    setWorkspaceScripts,
    snapshotErrors,
    snapshots,
    summary,
    visibleScripts,
    workspaceScripts,
  }
}
