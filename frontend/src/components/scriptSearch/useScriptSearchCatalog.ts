import { useDeferredValue, useEffect, useMemo, useState } from 'react'
import { api, type StrategyScoutGroup } from '../../lib/api'
import { loadScriptsByIds, searchScripts } from '../../lib/scriptCatalog'
import {
  buildKindCounts,
  buildLibraryGroupByScriptId,
  buildScriptOptions,
  countCatalogScripts,
  filterVisibleScripts,
  getScriptResultLabel,
} from './scriptSearchCatalogModel'
import {
  DEFAULT_ALLOWED_KINDS,
  SCRIPT_KIND_FILTERS,
  SCRIPT_QUALITY_FILTERS,
  SCRIPT_SEARCH_LIMIT,
  normalizeKindFilter,
  normalizeScriptKind,
  type ScriptCatalogScope,
  type ScriptKindFilter,
  type ScriptOption,
  type ScriptQualityFilter,
  type ScriptSelectableKind,
} from './scriptSearchModel'
import {
  readRecentScriptIds,
  readSelectorViewMode,
  writeSelectorViewMode,
} from './scriptSearchStorage'
import type { ScriptSelectorViewMode } from './scriptSearchTypes'

type UseScriptSearchCatalogParams = {
  open: boolean
  scripts: ScriptOption[]
  activeScriptId: string | null
  allowLibrary: boolean
  showQualityFilter: boolean
  allowedKinds?: readonly ScriptSelectableKind[]
  defaultKindFilter: ScriptKindFilter
}

export default function useScriptSearchCatalog({
  open,
  scripts,
  activeScriptId,
  allowLibrary,
  showQualityFilter,
  allowedKinds,
  defaultKindFilter,
}: UseScriptSearchCatalogParams) {
  const [query, setQuery] = useState('')
  const [recentScriptIds, setRecentScriptIds] = useState<string[]>([])
  const [recentScripts, setRecentScripts] = useState<ScriptOption[]>([])
  const [remoteScripts, setRemoteScripts] = useState<ScriptOption[]>([])
  const [isLoadingScripts, setIsLoadingScripts] = useState(false)
  const [scriptLoadError, setScriptLoadError] = useState<string | null>(null)
  const [viewMode, setViewMode] = useState<ScriptSelectorViewMode>('compact')
  const [kindFilter, setKindFilter] = useState<ScriptKindFilter>('all')
  const [qualityFilter, setQualityFilter] = useState<ScriptQualityFilter>('all')
  const [catalogScope, setCatalogScope] = useState<ScriptCatalogScope>('my')
  const [libraryGroups, setLibraryGroups] = useState<StrategyScoutGroup[]>([])
  const [libraryGroupsLoading, setLibraryGroupsLoading] = useState(false)
  const [libraryGroupsError, setLibraryGroupsError] = useState<string | null>(null)
  const [selectedLibraryFamilyKey, setSelectedLibraryFamilyKey] = useState<string | null>(null)
  const deferredQuery = useDeferredValue(query)
  const normalizedQuery = deferredQuery.trim().toLowerCase()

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

  const remoteQuality =
    showQualityFilter && qualityFilter === 'cpu_gpu_parity' ? qualityFilter : undefined
  const shouldLoadRemoteScripts =
    catalogScope === 'library' || Boolean(normalizedQuery) || Boolean(remoteQuality)
  const remoteKind = shouldLoadRemoteScripts
    ? remoteQuality === 'cpu_gpu_parity'
      ? 'strategy'
      : kindFilter !== 'all'
        ? kindFilter
        : normalizedAllowedKinds.length === 1
          ? normalizedAllowedKinds[0]
          : undefined
    : undefined

  const kindFilterOptions = useMemo(
    () =>
      SCRIPT_KIND_FILTERS.filter(
        (filter) => filter.id === 'all' || allowedKindSet.has(filter.id),
      ),
    [allowedKindSet],
  )

  useEffect(() => {
    if (!open) return
    setQuery('')
    setKindFilter(defaultResolvedKindFilter)
    setQualityFilter('all')
    setCatalogScope('my')
    setSelectedLibraryFamilyKey(null)
    setRecentScriptIds(readRecentScriptIds())
    setViewMode(readSelectorViewMode())
  }, [defaultResolvedKindFilter, open])

  useEffect(() => {
    if (allowLibrary || catalogScope !== 'library') return
    setCatalogScope('my')
    setSelectedLibraryFamilyKey(null)
  }, [allowLibrary, catalogScope])

  useEffect(() => {
    if (showQualityFilter || qualityFilter === 'all') return
    setQualityFilter('all')
  }, [qualityFilter, showQualityFilter])

  useEffect(() => {
    if (!open || !shouldLoadRemoteScripts) {
      setRemoteScripts([])
      setIsLoadingScripts(false)
      setScriptLoadError(null)
      return
    }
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
              quality: remoteQuality,
              scope: catalogScope,
            }
          : {
              kind: remoteKind,
              limit: SCRIPT_SEARCH_LIMIT,
              quality: remoteQuality,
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
  }, [catalogScope, normalizedQuery, open, remoteKind, remoteQuality, shouldLoadRemoteScripts])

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
    return buildScriptOptions({
      catalogScope,
      isLoadingScripts,
      normalizedQuery,
      recentScripts,
      remoteScripts,
      scripts,
      useRemoteScripts: shouldLoadRemoteScripts,
    })
  }, [catalogScope, isLoadingScripts, normalizedQuery, recentScripts, remoteScripts, scripts, shouldLoadRemoteScripts])

  const allowedScriptOptions = useMemo(
    () =>
      scriptOptions.filter((script) => {
        const kind = normalizeScriptKind(script.kind)
        return kind !== 'other' && allowedKindSet.has(kind)
      }),
    [allowedKindSet, scriptOptions],
  )

  const kindCounts = useMemo(
    () => buildKindCounts(allowedScriptOptions),
    [allowedScriptOptions],
  )

  const selectedLibraryGroup = useMemo(
    () =>
      selectedLibraryFamilyKey
        ? libraryGroups.find((group) => group.family_key === selectedLibraryFamilyKey) ?? null
        : null,
    [libraryGroups, selectedLibraryFamilyKey],
  )

  const libraryGroupByScriptId = useMemo(
    () => buildLibraryGroupByScriptId(libraryGroups),
    [libraryGroups],
  )

  const visibleScripts = useMemo(() => {
    return filterVisibleScripts({
      activeScriptId,
      catalogScope,
      kindFilter,
      normalizedQuery,
      recentRank,
      scripts: allowedScriptOptions,
      selectedLibraryGroup,
    })
  }, [activeScriptId, allowedScriptOptions, catalogScope, kindFilter, normalizedQuery, recentRank, selectedLibraryGroup])

  const resultLabel = getScriptResultLabel(kindFilter)

  const catalogCount = countCatalogScripts({
    allowedKindSet,
    allowedScriptOptions,
    catalogScope,
    normalizedQuery,
    scripts,
  })

  const updateViewMode = (nextMode: ScriptSelectorViewMode) => {
    setViewMode(nextMode)
    writeSelectorViewMode(nextMode)
  }

  const updateKindFilter = (nextFilter: ScriptKindFilter) => {
    setKindFilter(nextFilter)
    if (nextFilter !== 'strategy') {
      setQualityFilter('all')
    }
  }

  const updateQualityFilter = (nextFilter: ScriptQualityFilter) => {
    setQualityFilter(nextFilter)
    if (nextFilter === 'cpu_gpu_parity') {
      setKindFilter('strategy')
    }
  }

  const handleCatalogScopeChange = (nextScope: ScriptCatalogScope) => {
    if (nextScope === 'library' && !allowLibrary) return
    setCatalogScope(nextScope)
    setQuery('')
    setKindFilter(defaultResolvedKindFilter)
    setQualityFilter('all')
    setSelectedLibraryFamilyKey(null)
  }

  return {
    catalogCount,
    catalogScope,
    handleCatalogScopeChange,
    isLoadingScripts,
    kindCounts,
    kindFilter,
    kindFilterOptions,
    qualityFilter,
    qualityFilterOptions: SCRIPT_QUALITY_FILTERS,
    libraryGroupByScriptId,
    libraryGroups,
    libraryGroupsError,
    libraryGroupsLoading,
    normalizedAllowedKindCount: normalizedAllowedKinds.length,
    normalizedQuery,
    query,
    recentRank,
    recentScripts,
    resultLabel,
    scriptLoadError,
    selectedLibraryFamilyKey,
    setKindFilter: updateKindFilter,
    setQualityFilter: updateQualityFilter,
    setQuery,
    setRecentScriptIds,
    setSelectedLibraryFamilyKey,
    updateViewMode,
    viewMode,
    visibleScripts,
  }
}
