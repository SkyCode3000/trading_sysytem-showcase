import { FolderInput } from 'lucide-react'
import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { api, type ScriptCompileStatus, type StrategyScoutGroup } from '../lib/api'
import { loadScriptsByIds, searchScripts, upsertCachedScript } from '../lib/scriptCatalog'
import { useAppEventsStore } from '../store/appEventsStore'
import { buildCompileSnapshot } from './scriptSearch/scriptCompileSnapshot'
import ScriptSearchFilters from './scriptSearch/ScriptSearchFilters'
import ScriptSearchHeader from './scriptSearch/ScriptSearchHeader'
import ScriptSearchRow from './scriptSearch/ScriptSearchRow'
import {
  COMPILE_DIAGNOSTICS_LIMIT,
  DEFAULT_ALLOWED_KINDS,
  SCRIPT_KIND_FILTERS,
  SCRIPT_ROW_HEIGHT_COMPACT,
  SCRIPT_ROW_HEIGHT_DIAGNOSTICS,
  SCRIPT_SEARCH_LIMIT,
  buildVirtualScriptWindow,
  normalizeKindFilter,
  normalizeScriptKind,
  type ScriptCatalogScope,
  type ScriptKindFilter,
  type ScriptOption,
  type ScriptSelectableKind,
} from './scriptSearch/scriptSearchModel'
import {
  readRecentScriptIds,
  readSelectorViewMode,
  rememberRecentScript,
  writeSelectorViewMode,
} from './scriptSearch/scriptSearchStorage'
import type { ScriptSelectorViewMode } from './scriptSearch/scriptSearchTypes'
import Modal from './ui/Modal'

type ScriptSearchModalProps = {
  open: boolean
  scripts: ScriptOption[]
  activeScriptId: string | null
  onSelect: (scriptId: string, script?: ScriptOption) => void
  onClose: () => void
  onOpenLibrary?: () => void
  title?: string
  allowedKinds?: readonly ScriptSelectableKind[]
  defaultKindFilter?: ScriptKindFilter
}

export default function ScriptSearchModal({
  open,
  scripts,
  activeScriptId,
  onSelect,
  onClose,
  onOpenLibrary,
  title = 'Script source',
  allowedKinds,
  defaultKindFilter = 'all',
}: ScriptSearchModalProps) {
  const liveScriptCompiles = useAppEventsStore((state) => state.scriptCompiles)
  const [query, setQuery] = useState('')
  const [recentScriptIds, setRecentScriptIds] = useState<string[]>([])
  const [recentScripts, setRecentScripts] = useState<ScriptOption[]>([])
  const [remoteScripts, setRemoteScripts] = useState<ScriptOption[]>([])
  const [isLoadingScripts, setIsLoadingScripts] = useState(false)
  const [scriptLoadError, setScriptLoadError] = useState<string | null>(null)
  const [compileStatusById, setCompileStatusById] = useState<Record<string, ScriptCompileStatus | null>>({})
  const [compileStatusLoading, setCompileStatusLoading] = useState(false)
  const [compileStatusError, setCompileStatusError] = useState<string | null>(null)
  const [viewMode, setViewMode] = useState<ScriptSelectorViewMode>('compact')
  const normalizedAllowedKinds = useMemo<ScriptSelectableKind[]>(() => {
    const source = allowedKinds && allowedKinds.length > 0 ? allowedKinds : DEFAULT_ALLOWED_KINDS
    return Array.from(new Set(source))
  }, [allowedKinds])
  const allowedKindSet = useMemo(
    () => new Set<ScriptSelectableKind>(normalizedAllowedKinds),
    [normalizedAllowedKinds],
  )
  const defaultResolvedKindFilter = useMemo(
    () => normalizeKindFilter(defaultKindFilter, normalizedAllowedKinds),
    [defaultKindFilter, normalizedAllowedKinds],
  )
  const remoteKind =
    normalizedAllowedKinds.length === 1 ? normalizedAllowedKinds[0] : undefined
  const kindFilterOptions = useMemo(
    () =>
      SCRIPT_KIND_FILTERS.filter(
        (filter) => filter.id === 'all' || allowedKindSet.has(filter.id),
      ),
    [allowedKindSet],
  )
  const [kindFilter, setKindFilter] = useState<ScriptKindFilter>(defaultResolvedKindFilter)
  const [catalogScope, setCatalogScope] = useState<ScriptCatalogScope>('my')
  const [libraryGroups, setLibraryGroups] = useState<StrategyScoutGroup[]>([])
  const [libraryGroupsLoading, setLibraryGroupsLoading] = useState(false)
  const [libraryGroupsError, setLibraryGroupsError] = useState<string | null>(null)
  const [selectedLibraryFamilyKey, setSelectedLibraryFamilyKey] = useState<string | null>(null)
  const [importingScriptId, setImportingScriptId] = useState<string | null>(null)
  const [importError, setImportError] = useState<string | null>(null)
  const inputRef = useRef<HTMLInputElement | null>(null)
  const listRef = useRef<HTMLDivElement | null>(null)
  const [scrollTop, setScrollTop] = useState(0)
  const [viewportHeight, setViewportHeight] = useState(0)
  const deferredQuery = useDeferredValue(query)
  const normalizedQuery = deferredQuery.trim().toLowerCase()

  useEffect(() => {
    if (!open) return
    setQuery('')
    setKindFilter(defaultResolvedKindFilter)
    setCatalogScope('my')
    setSelectedLibraryFamilyKey(null)
    setImportError(null)
    setScrollTop(0)
    const recentIds = readRecentScriptIds()
    setRecentScriptIds(recentIds)
    setViewMode(readSelectorViewMode())
    const timer = window.setTimeout(() => inputRef.current?.focus(), 0)
    return () => window.clearTimeout(timer)
  }, [defaultResolvedKindFilter, open])

  useEffect(() => {
    if (!open) return
    const node = listRef.current
    if (!node) return

    const syncViewportHeight = () => {
      setViewportHeight(node.clientHeight)
      setScrollTop(node.scrollTop)
    }
    syncViewportHeight()

    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(syncViewportHeight)
    observer.observe(node)
    return () => observer.disconnect()
  }, [open])

  useEffect(() => {
    if (!open) return
    let cancelled = false
    setRemoteScripts([])
    setSelectedLibraryFamilyKey(null)
    const timer = window.setTimeout(() => {
      setIsLoadingScripts(true)
      setScriptLoadError(null)
      void searchScripts(
        normalizedQuery
          ? {
              query: normalizedQuery,
              kind: remoteKind,
              limit: SCRIPT_SEARCH_LIMIT,
              scope: catalogScope,
            }
          : {
              kind: remoteKind,
              limit: SCRIPT_SEARCH_LIMIT,
              scope: catalogScope,
            },
      )
        .then((items) => {
          if (!cancelled) {
            setRemoteScripts(items)
          }
        })
        .catch((err) => {
          if (!cancelled) {
            setScriptLoadError(err instanceof Error ? err.message : 'Failed to load scripts')
            setRemoteScripts([])
          }
        })
        .finally(() => {
          if (!cancelled) {
            setIsLoadingScripts(false)
          }
        })
    }, normalizedQuery ? 140 : 0)

    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [catalogScope, normalizedQuery, open, remoteKind])

  useEffect(() => {
    if (!open || catalogScope !== 'my' || recentScriptIds.length === 0) {
      setRecentScripts([])
      return
    }
    let cancelled = false
    void loadScriptsByIds(recentScriptIds, { scope: 'my' })
      .then((items) => {
        if (!cancelled) {
          setRecentScripts(items)
        }
      })
      .catch(() => {
        if (!cancelled) setRecentScripts([])
      })

    return () => {
      cancelled = true
    }
  }, [catalogScope, open, recentScriptIds])

  const recentRank = useMemo(
    () => new Map(recentScriptIds.map((scriptId, index) => [scriptId, index])),
    [recentScriptIds],
  )

  useEffect(() => {
    if (!open || catalogScope !== 'library') {
      setLibraryGroups([])
      setLibraryGroupsLoading(false)
      setLibraryGroupsError(null)
      return
    }

    let cancelled = false
    setLibraryGroupsLoading(true)
    setLibraryGroupsError(null)
    void api
      .strategyScout({
        scope: 'library',
        limit: 24,
        group_limit: 18,
        min_score: 45,
      })
      .then((response) => {
        if (!cancelled) setLibraryGroups(response.groups)
      })
      .catch((err) => {
        if (!cancelled) {
          setLibraryGroups([])
          setLibraryGroupsError(err instanceof Error ? err.message : 'Failed to load library categories')
        }
      })
      .finally(() => {
        if (!cancelled) setLibraryGroupsLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [catalogScope, open])

  const scriptOptions = useMemo(() => {
    if (catalogScope === 'library') {
      return remoteScripts
    }
    const source =
      remoteScripts.length > 0 || normalizedQuery || isLoadingScripts
        ? remoteScripts
        : scripts
    const byId = new Map<string, ScriptOption>()
    for (const script of source) {
      byId.set(script.id, script)
    }
    for (const script of recentScripts) {
      byId.set(script.id, script)
    }
    return Array.from(byId.values())
  }, [catalogScope, isLoadingScripts, normalizedQuery, recentScripts, remoteScripts, scripts])

  const allowedScriptOptions = useMemo(
    () =>
      scriptOptions.filter((script) => {
        const kind = normalizeScriptKind(script.kind)
        return kind !== 'other' && allowedKindSet.has(kind)
      }),
    [allowedKindSet, scriptOptions],
  )

  const kindCounts = useMemo(() => {
    const counts: Record<ScriptKindFilter, number> = {
      all: allowedScriptOptions.length,
      strategy: 0,
      indicator: 0,
      library: 0,
    }
    for (const script of allowedScriptOptions) {
      const scriptKind = normalizeScriptKind(script.kind)
      if (scriptKind === 'strategy' || scriptKind === 'indicator' || scriptKind === 'library') {
        counts[scriptKind] += 1
      }
    }
    return counts
  }, [allowedScriptOptions])

  const selectedLibraryGroup = useMemo(
    () =>
      selectedLibraryFamilyKey
        ? libraryGroups.find((group) => group.family_key === selectedLibraryFamilyKey) ?? null
        : null,
    [libraryGroups, selectedLibraryFamilyKey],
  )

  const libraryGroupByScriptId = useMemo(() => {
    const groupByScriptId = new Map<string, StrategyScoutGroup>()
    for (const group of libraryGroups) {
      groupByScriptId.set(group.representative_script_id, group)
      for (const script of group.sample_scripts) {
        groupByScriptId.set(script.script_id, group)
      }
    }
    return groupByScriptId
  }, [libraryGroups])

  const visibleScripts = useMemo(() => {
    const filtered = allowedScriptOptions.filter((script) => {
      const matchesQuery = !normalizedQuery || script.name.toLowerCase().includes(normalizedQuery)
      const matchesKind =
        kindFilter === 'all' || normalizeScriptKind(script.kind) === kindFilter
      const matchesLibraryGroup =
        catalogScope !== 'library' ||
        !selectedLibraryGroup ||
        script.id === selectedLibraryGroup.representative_script_id ||
        selectedLibraryGroup.sample_scripts.some((sample) => sample.script_id === script.id)
      return matchesQuery && matchesKind && matchesLibraryGroup
    })

    return filtered.sort((left, right) => {
      const leftIsCurrent = left.id === activeScriptId
      const rightIsCurrent = right.id === activeScriptId
      if (leftIsCurrent !== rightIsCurrent) return leftIsCurrent ? -1 : 1

      const leftRecent = recentRank.get(left.id) ?? Number.MAX_SAFE_INTEGER
      const rightRecent = recentRank.get(right.id) ?? Number.MAX_SAFE_INTEGER
      if (leftRecent !== rightRecent) return leftRecent - rightRecent

      return left.name.localeCompare(right.name)
    })
  }, [activeScriptId, allowedScriptOptions, catalogScope, kindFilter, normalizedQuery, recentRank, selectedLibraryGroup])

  const resultLabel =
    SCRIPT_KIND_FILTERS.find((filter) => filter.id === kindFilter)?.resultLabel ?? 'scripts'
  const catalogCount =
    catalogScope === 'library'
      ? allowedScriptOptions.length
      : normalizedQuery
        ? allowedScriptOptions.length
        : Math.max(
            scripts.filter((script) => {
              const kind = normalizeScriptKind(script.kind)
              return kind !== 'other' && allowedKindSet.has(kind)
            }).length,
            allowedScriptOptions.length,
          )
  const rowHeight =
    catalogScope === 'my' && viewMode === 'diagnostics'
      ? SCRIPT_ROW_HEIGHT_DIAGNOSTICS
      : SCRIPT_ROW_HEIGHT_COMPACT
  const virtualWindow = useMemo(
    () =>
      buildVirtualScriptWindow({
        items: visibleScripts,
        rowHeight,
        scrollTop,
        viewportHeight,
      }),
    [rowHeight, scrollTop, viewportHeight, visibleScripts],
  )

  const diagnosticScripts = useMemo(
    () =>
      catalogScope === 'my' && viewMode === 'diagnostics'
        ? virtualWindow.items.slice(0, COMPILE_DIAGNOSTICS_LIMIT)
        : [],
    [catalogScope, viewMode, virtualWindow.items],
  )

  useEffect(() => {
    const node = listRef.current
    if (node) node.scrollTop = 0
    setScrollTop(0)
  }, [catalogScope, kindFilter, normalizedQuery, selectedLibraryFamilyKey, viewMode])

  useEffect(() => {
    if (!open || diagnosticScripts.length === 0) {
      setCompileStatusLoading(false)
      return
    }
    const missingScripts = diagnosticScripts.filter(
      (script) => compileStatusById[script.id] === undefined,
    )
    if (missingScripts.length === 0) return
    let cancelled = false
    setCompileStatusLoading(true)
    setCompileStatusError(null)

    void Promise.allSettled(
      missingScripts.map(async (script) => ({
        scriptId: script.id,
        status: await api.getScriptCompileStatus(script.id),
      })),
    )
      .then((results) => {
        if (cancelled) return
        const nextStatuses: Record<string, ScriptCompileStatus | null> = {}
        let successCount = 0
        for (const result of results) {
          if (result.status !== 'fulfilled') continue
          nextStatuses[result.value.scriptId] = result.value.status
          successCount += 1
        }
        if (successCount === 0 && missingScripts.length > 0) {
          setCompileStatusError('Failed to load saved compile diagnostics.')
        }
        setCompileStatusById((prev) => ({ ...prev, ...nextStatuses }))
      })
      .finally(() => {
        if (!cancelled) {
          setCompileStatusLoading(false)
        }
      })

    return () => {
      cancelled = true
    }
  }, [compileStatusById, diagnosticScripts, open])

  useEffect(() => {
    if (!open) return
    setCompileStatusById((prev) => {
      const next = { ...prev }
      let changed = false
      for (const script of visibleScripts) {
        const liveStatus = liveScriptCompiles[script.id]
        if (!liveStatus) continue
        next[script.id] = {
          ...(next[script.id] ?? {
            job_id: liveStatus.job_id,
            script_id: liveStatus.script_id,
            script_name: liveStatus.script_name,
            version: liveStatus.version,
            status: liveStatus.status,
            stage: liveStatus.stage,
            progress: liveStatus.progress,
            cuda_ready: liveStatus.cuda_ready,
            cuda_fast_ready: liveStatus.cuda_fast_ready,
            artifacts: [],
            created_at: liveStatus.created_at,
            updated_at: liveStatus.updated_at,
          }),
          ...liveStatus,
          artifacts: liveStatus.artifacts ?? next[script.id]?.artifacts ?? [],
        }
        changed = true
      }
      return changed ? next : prev
    })
  }, [liveScriptCompiles, open, visibleScripts])

  const handleSelect = async (script: ScriptOption) => {
    if (catalogScope === 'library') {
      setImportingScriptId(script.id)
      setImportError(null)
      try {
        const imported = await api.importLibraryScript(script.id)
        upsertCachedScript(imported)
        rememberRecentScript(imported.id)
        setRecentScriptIds(readRecentScriptIds())
        onSelect(imported.id, imported)
        onClose()
      } catch (err) {
        setImportError(err instanceof Error ? err.message : 'Failed to import script')
      } finally {
        setImportingScriptId(null)
      }
      return
    }

    const scriptId = script.id
    rememberRecentScript(scriptId)
    setRecentScriptIds(readRecentScriptIds())
    onSelect(scriptId, script)
    onClose()
  }

  const updateViewMode = (nextMode: ScriptSelectorViewMode) => {
    setViewMode(nextMode)
    writeSelectorViewMode(nextMode)
  }

  const handleCatalogScopeChange = (nextScope: ScriptCatalogScope) => {
    setCatalogScope(nextScope)
    setQuery('')
    setKindFilter(defaultResolvedKindFilter)
    setSelectedLibraryFamilyKey(null)
    setImportError(null)
  }

  const handleOpenLibrary = () => {
    onOpenLibrary?.()
    onClose()
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      ariaLabel={title}
      overlayClassName="items-start overflow-y-auto px-3 py-5 md:px-5 md:py-7"
      panelClassName="my-auto h-[min(720px,86vh)] w-[min(980px,94vw)] overflow-hidden p-0"
    >
      <div className="flex h-full flex-col">
        <ScriptSearchHeader
          catalogCount={catalogCount}
          catalogScope={catalogScope}
          onClose={onClose}
          onOpenLibrary={onOpenLibrary ? handleOpenLibrary : undefined}
          onViewModeChange={updateViewMode}
          title={title}
          viewMode={viewMode}
        />

        <ScriptSearchFilters
          activeScriptId={activeScriptId}
          catalogCount={catalogCount}
          catalogScope={catalogScope}
          inputRef={inputRef}
          kindCounts={kindCounts}
          kindFilter={kindFilter}
          kindFilterOptions={kindFilterOptions}
          libraryGroups={libraryGroups}
          libraryGroupsError={libraryGroupsError}
          libraryGroupsLoading={libraryGroupsLoading}
          normalizedAllowedKindCount={normalizedAllowedKinds.length}
          normalizedQuery={normalizedQuery}
          onCatalogScopeChange={handleCatalogScopeChange}
          onKindFilterChange={setKindFilter}
          onLibraryFamilySelect={setSelectedLibraryFamilyKey}
          onQueryChange={setQuery}
          onRecentSelect={(script) => void handleSelect(script)}
          query={query}
          recentScripts={recentScripts}
          selectedLibraryFamilyKey={selectedLibraryFamilyKey}
        />

        <div className="flex min-h-0 flex-1 flex-col px-5 py-4">
          <div className="mb-2 flex items-center justify-between gap-3 text-xs text-muted-foreground">
            <span>
              {isLoadingScripts
                ? 'Loading scripts...'
                : `${visibleScripts.length} ${resultLabel}${scriptLoadError ? ' (cached)' : ''}`}
            </span>
            {compileStatusLoading ? <span>Syncing compile diagnostics...</span> : null}
          </div>
          {importError ? (
            <div className="mb-2 rounded-lg border border-[hsl(var(--tv-red)/0.28)] bg-[hsl(var(--tv-red)/0.1)] px-3 py-2 text-xs text-destructive">
              {importError}
            </div>
          ) : null}

          <div className="min-h-0 overflow-hidden rounded-[14px] border border-border/70 bg-[hsl(var(--surface-soft)/0.12)]">
            <div
              ref={listRef}
              className="h-full overflow-y-auto"
              onScroll={(event) => setScrollTop(event.currentTarget.scrollTop)}
            >
              {visibleScripts.length === 0 ? (
                <div className="flex h-full min-h-[240px] items-center justify-center px-6 text-center">
                  <div>
                    <div className="text-sm font-medium text-foreground">No matching scripts</div>
                    <div className="mt-1 text-xs text-muted-foreground">Try another name or type filter.</div>
                    {catalogScope === 'my' && onOpenLibrary ? (
                      <button
                        type="button"
                        onClick={handleOpenLibrary}
                        className="mt-4 inline-flex h-9 items-center gap-2 rounded-lg border border-[hsl(var(--primary)/0.24)] bg-[hsl(var(--surface-soft)/0.64)] px-3 text-xs font-semibold text-[hsl(var(--primary)/0.95)] transition hover:bg-[hsl(var(--surface-soft)/0.82)]"
                      >
                        <FolderInput size={14} />
                        Open Import Library
                      </button>
                    ) : null}
                  </div>
                </div>
              ) : (
                <div
                  style={{
                    paddingTop: virtualWindow.paddingTop,
                    paddingBottom: virtualWindow.paddingBottom,
                  }}
                >
                  {virtualWindow.items.map((script) => {
                    const compileSnapshot =
                      catalogScope === 'my'
                        ? buildCompileSnapshot(
                            compileStatusById[script.id] ?? null,
                            compileStatusLoading,
                            compileStatusError,
                          )
                        : null
                    const libraryGroup =
                      catalogScope === 'library' ? libraryGroupByScriptId.get(script.id) ?? null : null

                    return (
                      <ScriptSearchRow
                        key={script.id}
                        activeScriptId={activeScriptId}
                        catalogScope={catalogScope}
                        compileSnapshot={compileSnapshot}
                        isImporting={importingScriptId === script.id}
                        isRecent={
                          catalogScope === 'my' &&
                          script.id !== activeScriptId &&
                          recentRank.has(script.id)
                        }
                        libraryGroup={libraryGroup}
                        onSelect={(selectedScript) => void handleSelect(selectedScript)}
                        rowHeight={rowHeight}
                        script={script}
                        viewMode={viewMode}
                      />
                    )
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </Modal>
  )
}
