import { Check, Clock3, FolderInput, Layers3, Search, SlidersHorizontal, X, Zap } from 'lucide-react'
import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { api, type ScriptCompileStatus } from '../lib/api'
import { cn } from '../lib/cn'
import { loadScriptsByIds, searchScripts } from '../lib/scriptCatalog'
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
}

type ScriptSearchModalProps = {
  open: boolean
  scripts: ScriptOption[]
  activeScriptId: string | null
  onSelect: (scriptId: string, script?: ScriptOption) => void
  onClose: () => void
  onOpenLibrary?: () => void
  title?: string
}

type ScriptKind = 'strategy' | 'indicator' | 'library' | 'other'
type ScriptKindFilter = 'all' | Exclude<ScriptKind, 'other'>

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
  const [kindFilter, setKindFilter] = useState<ScriptKindFilter>('all')
  const inputRef = useRef<HTMLInputElement | null>(null)
  const listRef = useRef<HTMLDivElement | null>(null)
  const [scrollTop, setScrollTop] = useState(0)
  const [viewportHeight, setViewportHeight] = useState(0)
  const deferredQuery = useDeferredValue(query)
  const normalizedQuery = deferredQuery.trim().toLowerCase()

  useEffect(() => {
    if (!open) return
    setQuery('')
    setKindFilter('all')
    setScrollTop(0)
    const recentIds = readRecentScriptIds()
    setRecentScriptIds(recentIds)
    setViewMode(readSelectorViewMode())
    const timer = window.setTimeout(() => inputRef.current?.focus(), 0)
    return () => window.clearTimeout(timer)
  }, [open])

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
    const timer = window.setTimeout(() => {
      setIsLoadingScripts(true)
      setScriptLoadError(null)
      void searchScripts(
        normalizedQuery
          ? {
              query: normalizedQuery,
              limit: SCRIPT_SEARCH_LIMIT,
            }
          : undefined,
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
  }, [normalizedQuery, open])

  useEffect(() => {
    if (!open || recentScriptIds.length === 0) {
      setRecentScripts([])
      return
    }
    let cancelled = false
    void loadScriptsByIds(recentScriptIds)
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
  }, [open, recentScriptIds])

  const recentRank = useMemo(
    () => new Map(recentScriptIds.map((scriptId, index) => [scriptId, index])),
    [recentScriptIds],
  )

  const scriptOptions = useMemo(() => {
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
  }, [isLoadingScripts, normalizedQuery, recentScripts, remoteScripts, scripts])

  const kindCounts = useMemo(() => {
    const counts: Record<ScriptKindFilter, number> = {
      all: scriptOptions.length,
      strategy: 0,
      indicator: 0,
      library: 0,
    }
    for (const script of scriptOptions) {
      const scriptKind = normalizeScriptKind(script.kind)
      if (scriptKind === 'strategy' || scriptKind === 'indicator' || scriptKind === 'library') {
        counts[scriptKind] += 1
      }
    }
    return counts
  }, [scriptOptions])

  const visibleScripts = useMemo(() => {
    const filtered = scriptOptions.filter((script) => {
      const matchesQuery = !normalizedQuery || script.name.toLowerCase().includes(normalizedQuery)
      const matchesKind =
        kindFilter === 'all' || normalizeScriptKind(script.kind) === kindFilter
      return matchesQuery && matchesKind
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
  }, [activeScriptId, kindFilter, normalizedQuery, recentRank, scriptOptions])

  const resultLabel =
    SCRIPT_KIND_FILTERS.find((filter) => filter.id === kindFilter)?.resultLabel ?? 'scripts'
  const catalogCount = normalizedQuery ? scripts.length : Math.max(scripts.length, scriptOptions.length)
  const rowHeight =
    viewMode === 'diagnostics' ? SCRIPT_ROW_HEIGHT_DIAGNOSTICS : SCRIPT_ROW_HEIGHT_COMPACT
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
    () => (viewMode === 'diagnostics' ? virtualWindow.items.slice(0, COMPILE_DIAGNOSTICS_LIMIT) : []),
    [viewMode, virtualWindow.items],
  )

  useEffect(() => {
    const node = listRef.current
    if (node) node.scrollTop = 0
    setScrollTop(0)
  }, [kindFilter, normalizedQuery, viewMode])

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

  const handleSelect = (script: ScriptOption) => {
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
            <div className="rounded-full border border-border/70 bg-[hsl(var(--surface-soft)/0.42)] px-2.5 py-1 text-[11px] text-muted-foreground">
              {catalogCount} saved scripts
            </div>
            {onOpenLibrary ? (
              <button
                type="button"
                onClick={handleOpenLibrary}
                className="hidden h-9 items-center gap-2 rounded-lg border border-border/75 bg-[hsl(var(--surface-soft)/0.34)] px-3 text-xs font-semibold text-foreground/88 transition hover:border-primary/22 hover:bg-[hsl(var(--surface-soft)/0.52)] hover:text-foreground md:inline-flex"
              >
                <FolderInput size={14} />
                Import Library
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
              placeholder="Search script"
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

          <div
            className="grid gap-2 sm:grid-cols-4"
            role="group"
            aria-label="Filter scripts by type"
          >
            {SCRIPT_KIND_FILTERS.map((filter) => {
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

          {recentScripts.length > 0 && !normalizedQuery ? (
            <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
              <div className="inline-flex items-center gap-1.5 whitespace-nowrap text-[11px] font-medium text-muted-foreground">
                <Clock3 size={12} />
                Recent
              </div>
              {recentScripts.slice(0, 6).map((script) => (
                <button
                  key={`recent-${script.id}`}
                  type="button"
                  onClick={() => handleSelect(script)}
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
                    {onOpenLibrary ? (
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
                    const isRecent = !isCurrent && recentRank.has(script.id)
                    const scriptKind = normalizeScriptKind(script.kind)
                    const compileSnapshot = buildCompileSnapshot(
                      compileStatusById[script.id] ?? null,
                      compileStatusLoading,
                      compileStatusError,
                    )

                    return (
                      <button
                        key={script.id}
                        data-testid="script-search-row"
                        type="button"
                        onClick={() => handleSelect(script)}
                        style={{ height: rowHeight }}
                        className={cn(
                          'flex w-full items-start justify-between gap-4 overflow-hidden border-b border-border/40 px-5 text-left transition last:border-b-0',
                          viewMode === 'diagnostics' ? 'py-4' : 'py-3',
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
                            {isCurrent ? (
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

                          <div className="mt-2 truncate text-xs text-muted-foreground">
                            {compileSnapshot.summary}
                          </div>

                          {viewMode === 'diagnostics' ? (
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

                        <div className="flex h-5 w-5 shrink-0 items-center justify-center">
                          {isCurrent ? <Check size={15} className="text-primary" /> : null}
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
