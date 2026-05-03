import {
  BookOpen,
  Check,
  Clock3,
  Copy,
  FolderInput,
  Layers3,
  Loader2,
  Search,
  SlidersHorizontal,
  UserRound,
  X,
  Zap,
} from 'lucide-react'
import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { api, type ScriptCompileStatus, type StrategyScoutGroup } from '../lib/api'
import { cn } from '../lib/cn'
import { loadScriptsByIds, searchScripts, upsertCachedScript } from '../lib/scriptCatalog'
import { useAppEventsStore } from '../store/appEventsStore'
import { buildCompileSnapshot, toneChipClassName } from './scriptSearch/scriptCompileSnapshot'
import {
  readRecentScriptIds,
  readSelectorViewMode,
  rememberRecentScript,
  writeSelectorViewMode,
} from './scriptSearch/scriptSearchStorage'
import type { ScriptSelectorViewMode } from './scriptSearch/scriptSearchTypes'
import IconButton from './ui/IconButton'
import Input from './ui/Input'
import Modal from './ui/Modal'

type ScriptOption = {
  id: string
  name: string
  kind?: string | null
  isPublic?: boolean
  is_public?: boolean
  code?: string
  version?: number
  created_at?: number
  updated_at?: number
}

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

type ScriptKind = 'strategy' | 'indicator' | 'library' | 'other'
type ScriptKindFilter = 'all' | Exclude<ScriptKind, 'other'>
type ScriptSelectableKind = Exclude<ScriptKind, 'other'>
type ScriptCatalogScope = 'my' | 'library'

const SCRIPT_SEARCH_LIMIT = 200
const COMPILE_DIAGNOSTICS_LIMIT = 30
const SCRIPT_ROW_HEIGHT_COMPACT = 82
const SCRIPT_ROW_HEIGHT_DIAGNOSTICS = 236
const SCRIPT_ROW_OVERSCAN = 6
const SCRIPT_KIND_FILTERS = [
  { id: 'all', label: 'All', resultLabel: 'scripts' },
  { id: 'strategy', label: 'Strategies', resultLabel: 'strategies' },
  { id: 'indicator', label: 'Indicators', resultLabel: 'indicators' },
  { id: 'library', label: 'Libraries', resultLabel: 'libraries' },
] satisfies Array<{ id: ScriptKindFilter; label: string; resultLabel: string }>
const DEFAULT_ALLOWED_KINDS = ['strategy', 'indicator', 'library'] as const satisfies readonly ScriptSelectableKind[]

const SCRIPT_KIND_LABELS: Record<ScriptKind, string> = {
  strategy: 'Strategy',
  indicator: 'Indicator',
  library: 'Library',
  other: 'Script',
}

const normalizeScriptKind = (kind: string | null | undefined): ScriptKind => {
  const value = kind?.trim().toLowerCase()
  if (value === 'strategy' || value === 'indicator' || value === 'library') return value
  return 'other'
}

const normalizeKindFilter = (
  filter: ScriptKindFilter,
  allowedKinds: ScriptSelectableKind[],
): ScriptKindFilter => {
  if (filter !== 'all' && allowedKinds.includes(filter)) return filter
  return allowedKinds.length === 1 ? allowedKinds[0] : 'all'
}

const buildVirtualScriptWindow = ({
  items,
  rowHeight,
  scrollTop,
  viewportHeight,
}: {
  items: ScriptOption[]
  rowHeight: number
  scrollTop: number
  viewportHeight: number
}) => {
  const visibleCount = viewportHeight > 0 ? Math.ceil(viewportHeight / rowHeight) : 8
  const startIndex = Math.max(0, Math.floor(scrollTop / rowHeight) - SCRIPT_ROW_OVERSCAN)
  const endIndex = Math.min(
    items.length,
    startIndex + visibleCount + SCRIPT_ROW_OVERSCAN * 2,
  )
  return {
    items: items.slice(startIndex, endIndex),
    startIndex,
    endIndex,
    paddingTop: startIndex * rowHeight,
    paddingBottom: Math.max(0, (items.length - endIndex) * rowHeight),
  }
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
        <div className="flex items-center justify-between gap-4 border-b border-border/60 px-5 py-4">
          <div className="min-w-0">
            <div className="truncate text-[18px] font-semibold text-foreground">{title}</div>
          </div>
          <div className="flex items-center gap-2">
            {catalogScope === 'my' ? (
            <div className="hidden items-center rounded-[12px] border border-border/70 bg-[hsl(var(--surface-soft)/0.28)] p-1 sm:flex">
              {(['compact', 'diagnostics'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => updateViewMode(mode)}
                  className={cn(
                    'rounded-[9px] px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.1em] transition',
                    viewMode === mode
                      ? 'bg-[hsl(var(--surface-soft)/0.92)] text-[hsl(var(--primary)/0.92)]'
                      : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  {mode}
                </button>
              ))}
            </div>
            ) : null}
            <div className="rounded-full border border-border/70 bg-[hsl(var(--surface-soft)/0.42)] px-2.5 py-1 text-[11px] text-muted-foreground">
              {catalogCount} {catalogScope === 'library' ? 'library scripts' : 'saved scripts'}
            </div>
            {onOpenLibrary ? (
              <button
                type="button"
                onClick={handleOpenLibrary}
                className="hidden h-9 items-center gap-2 rounded-lg border border-border/75 bg-[hsl(var(--surface-soft)/0.34)] px-3 text-xs font-semibold text-foreground/88 transition hover:border-primary/22 hover:bg-[hsl(var(--surface-soft)/0.52)] hover:text-foreground md:inline-flex"
              >
                <FolderInput size={14} />
                TV import
              </button>
            ) : null}
            <IconButton
              icon={<X size={15} />}
              onClick={onClose}
              title="Close"
              className="h-9 w-9 rounded-[11px]"
            />
          </div>
        </div>

        <div className="space-y-3 border-b border-border/50 px-5 py-4">
          <div className="grid gap-2 sm:grid-cols-2" role="tablist" aria-label="Script catalog">
            {[
              { id: 'my' as const, label: 'My scripts', icon: UserRound },
              { id: 'library' as const, label: 'Shared library', icon: BookOpen },
            ].map((item) => {
              const Icon = item.icon
              const isActive = item.id === catalogScope
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => {
                    setCatalogScope(item.id)
                    setQuery('')
                    setKindFilter(defaultResolvedKindFilter)
                    setSelectedLibraryFamilyKey(null)
                    setImportError(null)
                  }}
                  className={cn(
                    'flex h-10 items-center justify-center gap-2 rounded-lg border text-xs font-semibold transition',
                    isActive
                      ? 'border-[hsl(var(--primary)/0.28)] bg-[hsl(var(--surface-soft)/0.82)] text-[hsl(var(--primary)/0.95)]'
                      : 'border-border/70 bg-[hsl(var(--surface-soft)/0.2)] text-muted-foreground hover:border-border hover:bg-[hsl(var(--surface-soft)/0.36)] hover:text-foreground',
                  )}
                >
                  <Icon size={14} />
                  {item.label}
                </button>
              )
            })}
          </div>

          <div className="relative">
            <Search
              size={16}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={catalogScope === 'library' ? 'Search shared library' : 'Search my scripts'}
              className="pl-9 pr-9"
              aria-label="Search script"
            />
            {query ? (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground transition hover:text-foreground"
                aria-label="Clear search"
              >
                <X size={14} />
              </button>
            ) : null}
          </div>

          {normalizedAllowedKinds.length > 1 ? (
            <div
              className="grid gap-2 sm:grid-cols-4"
              role="group"
              aria-label="Filter scripts by type"
            >
              {kindFilterOptions.map((filter) => {
                const isActive = filter.id === kindFilter
                return (
                  <button
                    key={filter.id}
                    type="button"
                    onClick={() => setKindFilter(filter.id)}
                    aria-pressed={isActive}
                    className={cn(
                      'flex h-10 items-center justify-between gap-2 rounded-lg border px-3 text-left text-xs font-semibold transition',
                      isActive
                        ? 'border-[hsl(var(--primary)/0.28)] bg-[hsl(var(--surface-soft)/0.82)] text-[hsl(var(--primary)/0.95)]'
                        : 'border-border/70 bg-[hsl(var(--surface-soft)/0.22)] text-muted-foreground hover:border-border hover:bg-[hsl(var(--surface-soft)/0.38)] hover:text-foreground',
                    )}
                  >
                    <span className="truncate">{filter.label}</span>
                    <span className="rounded-md border border-current/10 bg-background/35 px-1.5 py-0.5 text-[10px] leading-none text-current/75">
                      {kindCounts[filter.id]}
                    </span>
                  </button>
                )
              })}
            </div>
          ) : null}

          {catalogScope === 'library' ? (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-3 text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                <span>Scout categories</span>
                {libraryGroupsLoading ? <span>Scanning...</span> : null}
              </div>
              <div className="flex gap-2 overflow-x-auto pb-0.5">
                <button
                  type="button"
                  onClick={() => setSelectedLibraryFamilyKey(null)}
                  aria-pressed={!selectedLibraryFamilyKey}
                  className={cn(
                    'flex min-h-14 min-w-[150px] flex-col justify-center rounded-lg border px-3 text-left transition',
                    !selectedLibraryFamilyKey
                      ? 'border-[hsl(var(--primary)/0.28)] bg-[hsl(var(--surface-soft)/0.78)]'
                      : 'border-border/70 bg-[hsl(var(--surface-soft)/0.18)] hover:bg-[hsl(var(--surface-soft)/0.34)]',
                  )}
                >
                  <span className="text-xs font-semibold text-foreground">All library</span>
                  <span className="mt-1 text-[11px] text-muted-foreground">{catalogCount} scripts</span>
                </button>

                {libraryGroups.map((group) => {
                  const isActive = selectedLibraryFamilyKey === group.family_key
                  return (
                    <button
                      key={group.family_key}
                      type="button"
                      onClick={() => setSelectedLibraryFamilyKey(group.family_key)}
                      aria-pressed={isActive}
                      className={cn(
                        'flex min-h-14 min-w-[220px] max-w-[260px] flex-col justify-center rounded-lg border px-3 text-left transition',
                        isActive
                          ? 'border-[hsl(var(--primary)/0.28)] bg-[hsl(var(--surface-soft)/0.78)]'
                          : 'border-border/70 bg-[hsl(var(--surface-soft)/0.18)] hover:bg-[hsl(var(--surface-soft)/0.34)]',
                      )}
                    >
                      <span className="truncate text-xs font-semibold text-foreground">
                        {group.representative_script_name}
                      </span>
                      <span className="mt-1 truncate text-[11px] text-muted-foreground">
                        {group.size} similar - {Math.round(group.top_score)} score
                        {group.tags.length > 0 ? ` - ${group.tags.slice(0, 2).join(', ')}` : ''}
                      </span>
                    </button>
                  )
                })}
              </div>
              {libraryGroupsError ? (
                <div className="text-xs text-destructive">{libraryGroupsError}</div>
              ) : null}
            </div>
          ) : null}

          {catalogScope === 'my' && recentScripts.length > 0 && !normalizedQuery ? (
            <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
              <div className="inline-flex items-center gap-1.5 whitespace-nowrap text-[11px] font-medium text-muted-foreground">
                <Clock3 size={12} />
                Recent
              </div>
              {recentScripts.slice(0, 6).map((script) => (
                <button
                  key={`recent-${script.id}`}
                  type="button"
                  onClick={() => void handleSelect(script)}
                  className={cn(
                    'inline-flex items-center gap-2 rounded-[11px] border px-2.5 py-1.5 text-xs transition',
                    script.id === activeScriptId
                      ? 'border-[hsl(var(--primary)/0.22)] bg-[hsl(var(--surface-soft)/0.9)] text-[hsl(var(--primary)/0.92)]'
                      : 'border-border/75 bg-[hsl(var(--surface-soft)/0.38)] text-foreground/88 hover:border-primary/18 hover:bg-[hsl(var(--surface-soft)/0.56)] hover:text-foreground',
                  )}
                >
                  <span className="truncate">{script.name}</span>
                </button>
              ))}
            </div>
          ) : null}
        </div>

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
                    const isCurrent = script.id === activeScriptId
                    const isRecent = catalogScope === 'my' && !isCurrent && recentRank.has(script.id)
                    const scriptKind = normalizeScriptKind(script.kind)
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
                    const isImporting = importingScriptId === script.id

                    return (
                      <button
                        key={script.id}
                        data-testid="script-search-row"
                        type="button"
                        onClick={() => void handleSelect(script)}
                        style={{ height: rowHeight }}
                        className={cn(
                          'flex w-full items-start justify-between gap-4 overflow-hidden border-b border-border/40 px-5 text-left transition last:border-b-0',
                          catalogScope === 'my' && viewMode === 'diagnostics' ? 'py-4' : 'py-3',
                          isCurrent
                            ? 'bg-[hsl(var(--surface-soft)/0.36)]'
                            : 'hover:bg-[hsl(var(--surface-soft)/0.26)]',
                        )}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex min-w-0 items-center gap-2">
                            <span className="truncate text-sm font-semibold text-foreground">{script.name}</span>
                            <span className="rounded-md border border-border/60 bg-[hsl(var(--surface-soft)/0.28)] px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">
                              {SCRIPT_KIND_LABELS[scriptKind]}
                            </span>
                            {catalogScope === 'my' && isCurrent ? (
                              <span className="rounded-full border border-[hsl(var(--primary)/0.22)] bg-[hsl(var(--surface-soft)/0.9)] px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-[hsl(var(--primary)/0.92)]">
                                Current
                              </span>
                            ) : null}
                            {isRecent ? (
                              <span className="rounded-full border border-border/70 bg-[hsl(var(--surface-soft)/0.34)] px-1.5 py-0.5 text-[10px] uppercase tracking-[0.12em] text-muted-foreground">
                                Recent
                              </span>
                            ) : null}
                          </div>

                          {catalogScope === 'library' ? (
                            <div className="mt-2 flex flex-wrap gap-1.5">
                              <span className="inline-flex items-center gap-1 rounded-full border border-border/65 bg-[hsl(var(--surface-soft)/0.28)] px-2 py-1 text-[10px] font-medium uppercase tracking-[0.12em] text-muted-foreground">
                                <BookOpen size={11} />
                                Shared
                              </span>
                              {libraryGroup?.tags.slice(0, 3).map((tag) => (
                                <span
                                  key={`${script.id}-${tag}`}
                                  className="inline-flex rounded-full border border-border/55 bg-[hsl(var(--surface-soft)/0.16)] px-2 py-1 text-[10px] font-medium uppercase tracking-[0.12em] text-muted-foreground"
                                >
                                  {tag}
                                </span>
                              ))}
                            </div>
                          ) : compileSnapshot ? (
                            <div className="mt-2 flex flex-wrap gap-1.5">
                              {(viewMode === 'diagnostics'
                                ? compileSnapshot.diagnosticChips
                                : compileSnapshot.compactChips
                              ).map((chip) => (
                                <span
                                  key={`${script.id}-${chip.label}`}
                                  className={cn(
                                    'inline-flex items-center gap-1 rounded-full border px-2 py-1 text-[10px] font-medium uppercase tracking-[0.12em]',
                                    toneChipClassName(chip.tone),
                                  )}
                                >
                                  {chip.tone === 'ok' ? <Check size={11} /> : null}
                                  {chip.tone === 'running' ? <Zap size={11} /> : null}
                                  {chip.label.includes('regs') ? <Layers3 size={11} /> : null}
                                  {chip.label.includes('metrics') ? <SlidersHorizontal size={11} /> : null}
                                  <span>{chip.label}</span>
                                </span>
                              ))}
                            </div>
                          ) : null}

                          <div className="mt-2 truncate text-xs text-muted-foreground">
                            {catalogScope === 'library'
                              ? libraryGroup
                                ? `${libraryGroup.size} similar scripts - ${Math.round(libraryGroup.top_score)} scout score`
                                : 'Shared library source'
                              : compileSnapshot?.summary}
                          </div>

                          {catalogScope === 'my' && viewMode === 'diagnostics' && compileSnapshot ? (
                            <div className="mt-3 grid gap-2 lg:grid-cols-2">
                              <div className="rounded-[12px] border border-border/65 bg-[hsl(var(--surface-soft)/0.18)] px-3 py-2.5">
                                <div className="mb-2 text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                                  GPU exact
                                </div>
                                {compileSnapshot.exactDetails.length > 0 ? (
                                  <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs">
                                    {compileSnapshot.exactDetails.map((detail) => (
                                      <div key={`${script.id}-exact-${detail.label}`} className="contents">
                                        <span className="text-muted-foreground">{detail.label}</span>
                                        <span className="truncate text-right text-foreground/92">{detail.value}</span>
                                      </div>
                                    ))}
                                  </div>
                                ) : (
                                  <div className="text-xs text-muted-foreground">
                                    {compileSnapshot.status?.cuda_reason ?? 'Exact kernel has not been exported yet.'}
                                  </div>
                                )}
                              </div>

                              <div className="rounded-[12px] border border-border/65 bg-[hsl(var(--surface-soft)/0.18)] px-3 py-2.5">
                                <div className="mb-2 text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                                  GPU fast
                                </div>
                                {compileSnapshot.fastDetails.length > 0 ? (
                                  <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs">
                                    {compileSnapshot.fastDetails.map((detail) => (
                                      <div key={`${script.id}-fast-${detail.label}`} className="contents">
                                        <span className="text-muted-foreground">{detail.label}</span>
                                        <span className="truncate text-right text-foreground/92">{detail.value}</span>
                                      </div>
                                    ))}
                                  </div>
                                ) : (
                                  <div className="text-xs text-muted-foreground">
                                    {compileSnapshot.status?.cuda_fast_reason ?? 'Fast kernel has not been exported yet.'}
                                  </div>
                                )}
                              </div>
                            </div>
                          ) : null}
                        </div>

                        <div className="flex shrink-0 items-center justify-center">
                          {catalogScope === 'library' ? (
                            <span className="inline-flex h-8 items-center gap-2 rounded-lg border border-[hsl(var(--primary)/0.22)] bg-[hsl(var(--surface-soft)/0.58)] px-2.5 text-xs font-semibold text-[hsl(var(--primary)/0.95)]">
                              {isImporting ? <Loader2 size={13} className="animate-spin" /> : <Copy size={13} />}
                              Import
                            </span>
                          ) : isCurrent ? (
                            <Check size={15} className="text-primary" />
                          ) : null}
                        </div>
                      </button>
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
