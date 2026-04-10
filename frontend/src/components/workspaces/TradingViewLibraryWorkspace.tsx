import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Download,
  ExternalLink,
  Eye,
  Heart,
  MessageSquare,
  RefreshCw,
  Search,
} from 'lucide-react'
import { shallow } from 'zustand/shallow'
import {
  api,
  type StrategyResponse,
  type TradingViewImportedStrategy,
  type TradingViewSearchItem,
} from '../../lib/api'
import { toStrategyListItems, upsertCachedStrategy } from '../../lib/strategyCatalog'
import { useAppStore } from '../../store/appStore'
import Button from '../ui/Button'
import Input from '../ui/Input'
import Modal from '../ui/Modal'
import Select from '../ui/Select'

type TradingViewLibraryWorkspaceProps = {
  onOpenStudio?: () => void
}

function TradingViewPreviewImage({
  src,
  alt,
  onOpen,
}: {
  src?: string | null
  alt: string
  onOpen?: (src: string, alt: string) => void
}) {
  const [failed, setFailed] = useState(false)
  const previewUrl = api.tradingviewPreviewUrl(src)

  useEffect(() => {
    setFailed(false)
  }, [previewUrl])

  if (!previewUrl || failed) {
    return (
      <div className="flex h-full min-h-[132px] items-center justify-center bg-[radial-gradient(circle_at_top,hsl(var(--primary)/0.14),transparent_65%)] px-4 text-center text-xs text-muted-foreground">
        Preview image unavailable
      </div>
    )
  }

  return (
    <button
      type="button"
      onClick={() => onOpen?.(previewUrl, alt)}
      className="group relative block h-full w-full overflow-hidden text-left"
      aria-label={`Open enlarged preview for ${alt}`}
    >
      <img
        src={previewUrl}
        alt={alt}
        className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]"
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
      />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center justify-between bg-[linear-gradient(180deg,transparent,hsl(var(--shadow)/0.72))] px-3 py-2 text-[11px] font-medium text-white/92 opacity-0 transition duration-200 group-hover:opacity-100">
        <span>Click to enlarge</span>
        <Eye size={13} />
      </div>
    </button>
  )
}

const formatCount = (value?: number | null) => {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return '0'
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(value >= 10_000_000 ? 0 : 1)}M`
  if (value >= 1_000) return `${(value / 1_000).toFixed(value >= 10_000 ? 0 : 1)}K`
  return String(Math.round(value))
}

const formatDate = (value?: number | null) => {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return 'n/a'
  return new Date(value).toLocaleDateString([], {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  })
}

const toSavedStrategy = (strategy: StrategyResponse) => ({
  id: strategy.id,
  name: strategy.name,
  code: strategy.code,
  createdAt: strategy.created_at,
  updatedAt: strategy.updated_at,
})

const isCompileCheckActive = (status?: string | null) => {
  const normalized = status?.trim().toLowerCase()
  return normalized === 'queued' || normalized === 'pending' || normalized === 'running'
}

type ImportActionMode = 'library' | 'studio'

export default function TradingViewLibraryWorkspace({
  onOpenStudio,
}: TradingViewLibraryWorkspaceProps) {
  const TRADINGVIEW_PAGE_SIZE = 24
  const TRADINGVIEW_MAX_PAGES = 10
  const {
    strategies,
    setStrategies,
    setCurrentStrategy,
    setCode,
  } = useAppStore(
    (state) => ({
      strategies: state.strategies,
      setStrategies: state.setStrategies,
      setCurrentStrategy: state.setCurrentStrategy,
      setCode: state.setCode,
    }),
    shallow,
  )

  const [query, setQuery] = useState('strategy')
  const [scriptType, setScriptType] = useState<'strategy' | 'indicator' | 'library' | 'all'>(
    'strategy',
  )
  const [sortMode, setSortMode] = useState<'default' | 'recent'>('default')
  const [searchResults, setSearchResults] = useState<TradingViewSearchItem[]>([])
  const [totalAvailableResults, setTotalAvailableResults] = useState<number | null>(null)
  const [totalAvailablePages, setTotalAvailablePages] = useState<number | null>(null)
  const [imports, setImports] = useState<TradingViewImportedStrategy[]>([])
  const [searching, setSearching] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)
  const [loadedPages, setLoadedPages] = useState(0)
  const [canLoadMore, setCanLoadMore] = useState(false)
  const [loadingImports, setLoadingImports] = useState(false)
  const [importingState, setImportingState] = useState<{
    externalId: string
    mode: ImportActionMode
  } | null>(null)
  const [workspaceError, setWorkspaceError] = useState<string | null>(null)
  const [searchInitialized, setSearchInitialized] = useState(false)
  const [previewLightbox, setPreviewLightbox] = useState<{ src: string; alt: string } | null>(null)

  const importsByExternalId = useMemo(
    () => new Map(imports.map((item) => [item.external_id, item])),
    [imports],
  )

  const fetchImports = useCallback(async () => {
    const response = await api.tradingviewListImports()
    setImports(response.items)
    return response.items
  }, [])

  const refreshImports = useCallback(async () => {
    setLoadingImports(true)
    try {
      await fetchImports()
    } catch (error) {
      setWorkspaceError(
        error instanceof Error ? error.message : 'Failed to load imported TradingView scripts.',
      )
    } finally {
      setLoadingImports(false)
    }
  }, [fetchImports])

  const runSearch = useCallback(async (targetPages = 1, previousCount = 0) => {
    const isLoadMore = targetPages > 1
    if (isLoadMore) {
      setLoadingMore(true)
    } else {
      setSearching(true)
    }
    setWorkspaceError(null)
    try {
      const response = await api.tradingviewSearch({
        query: query.trim() || 'strategy',
        pages: Math.max(1, targetPages),
        limit: 200,
        script_type: scriptType,
        sort: sortMode,
      })
      setSearchResults(response.items)
      setLoadedPages(targetPages)
      setTotalAvailableResults(response.total_available_results ?? null)
      setTotalAvailablePages(response.total_available_pages ?? null)
      const filledRequestedWindow =
        response.items.length >= Math.min(targetPages * TRADINGVIEW_PAGE_SIZE, 200)
      const grew = response.items.length > previousCount
      setCanLoadMore(
        (response.total_available_pages
          ? targetPages < Math.min(response.total_available_pages, TRADINGVIEW_MAX_PAGES)
          : targetPages < TRADINGVIEW_MAX_PAGES && filledRequestedWindow && (!isLoadMore || grew)),
      )
      setSearchInitialized(true)
    } catch (error) {
      setWorkspaceError(
        error instanceof Error ? error.message : 'Failed to search TradingView strategies.',
      )
      setSearchInitialized(true)
    } finally {
      if (isLoadMore) {
        setLoadingMore(false)
      } else {
        setSearching(false)
      }
    }
  }, [query, scriptType, sortMode])

  useEffect(() => {
    void refreshImports()
  }, [refreshImports])

  useEffect(() => {
    if (searchInitialized) return
    void runSearch()
  }, [runSearch, searchInitialized])

  const openStrategyInStudio = useCallback(
    async (strategyId: string) => {
      const cached = strategies.find((strategy) => strategy.id === strategyId)
      if (cached) {
        setCurrentStrategy(cached)
        setCode(cached.code)
        onOpenStudio?.()
        return
      }

      const strategy = await api.getStrategy(strategyId)
      setStrategies(toStrategyListItems(upsertCachedStrategy(strategy)))
      setCurrentStrategy(toSavedStrategy(strategy))
      setCode(strategy.code)
      onOpenStudio?.()
    },
    [onOpenStudio, setCode, setCurrentStrategy, setStrategies, strategies],
  )

  const waitForImportCheck = useCallback(
    async (strategyId: string, externalId: string) => {
      for (let attempt = 0; attempt < 10; attempt += 1) {
        const items = await fetchImports()
        const imported =
          items.find((candidate) => candidate.strategy_id === strategyId) ??
          items.find((candidate) => candidate.external_id === externalId)

        if (imported && !isCompileCheckActive(imported.engine_last_status)) {
          return imported
        }

        await new Promise((resolve) => {
          window.setTimeout(resolve, attempt === 0 ? 900 : 1500)
        })
      }

      return null
    },
    [fetchImports],
  )

  const handleImport = useCallback(
    async (item: TradingViewSearchItem, mode: ImportActionMode) => {
      setImportingState({ externalId: item.external_id, mode })
      setWorkspaceError(null)
      try {
        const response = await api.tradingviewImport({
          detail_url: item.detail_url,
          search_item: item.raw_search_item,
        })
        setStrategies(toStrategyListItems(upsertCachedStrategy(response.strategy)))

        await fetchImports()

        if (response.queued_compile) {
          await waitForImportCheck(response.strategy.id, item.external_id)
        }

        if (mode === 'studio') {
          await openStrategyInStudio(response.strategy.id)
        }
      } catch (error) {
        setWorkspaceError(
          error instanceof Error ? error.message : 'Failed to import TradingView script.',
        )
      } finally {
        setImportingState(null)
      }
    },
    [fetchImports, openStrategyInStudio, setStrategies, waitForImportCheck],
  )

  const handleSearchSubmit = useCallback(
    (event?: React.FormEvent<HTMLFormElement>) => {
      event?.preventDefault()
      void runSearch()
    },
    [runSearch],
  )

  const handleLoadMore = useCallback(() => {
    if (loadingMore || searching || !canLoadMore) return
    void runSearch(loadedPages + 1, searchResults.length)
  }, [canLoadMore, loadedPages, loadingMore, runSearch, searchResults.length, searching])

  return (
    <main className="flex-1 overflow-hidden px-4 pb-4">
      <div className="grid h-full min-h-0 gap-4 xl:grid-cols-[360px_minmax(0,1fr)]">
        <section className="shell-panel flex min-h-0 flex-col overflow-hidden rounded-[28px]">
          <div className="border-b border-border/70 bg-[radial-gradient(circle_at_top_left,hsl(var(--primary)/0.18),transparent_52%),linear-gradient(180deg,hsl(var(--surface-soft)/0.62),transparent)] px-5 py-5">
            <div className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[hsl(var(--primary)/0.85)]">
              TradingView Importer
            </div>
            <h2 className="mt-2 text-2xl font-semibold text-foreground">Public strategy library</h2>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">
              Search public TradingView scripts and import them into Studio.
            </p>
          </div>

          <form className="space-y-4 px-5 py-5" onSubmit={handleSearchSubmit}>
            <div>
              <label className="mb-2 block text-xs font-medium uppercase tracking-[0.14em] text-muted-foreground">
                Search query
              </label>
              <Input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="strategy, mean reversion, breakout..."
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-2 block text-xs font-medium uppercase tracking-[0.14em] text-muted-foreground">
                  Script Type
                </label>
                <Select
                  value={scriptType}
                  onChange={(event) =>
                    setScriptType(
                      event.target.value as 'strategy' | 'indicator' | 'library' | 'all',
                    )
                  }
                >
                  <option value="strategy">Strategies</option>
                  <option value="indicator">Indicators</option>
                  <option value="library">Library</option>
                  <option value="all">All</option>
                </Select>
              </div>
              <div>
                <label className="mb-2 block text-xs font-medium uppercase tracking-[0.14em] text-muted-foreground">
                  Sort
                </label>
                <Select
                  value={sortMode}
                  onChange={(event) => setSortMode(event.target.value as 'default' | 'recent')}
                >
                  <option value="default">Default</option>
                  <option value="recent">Recent</option>
                </Select>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <Button
                variant="primary"
                size="sm"
                type="submit"
                disabled={searching || loadingMore}
              >
                {searching ? <RefreshCw size={14} className="animate-spin" /> : <Search size={14} />}
                Search TradingView
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => void refreshImports()}
                disabled={loadingImports}
              >
                {loadingImports ? (
                  <RefreshCw size={14} className="animate-spin" />
                ) : (
                  <RefreshCw size={14} />
                )}
                Refresh DB imports
              </Button>
            </div>

            {workspaceError ? (
              <div className="rounded-[20px] border border-[hsl(var(--tv-red)/0.3)] bg-[hsl(var(--tv-red)/0.1)] px-4 py-3 text-sm text-destructive">
                {workspaceError}
              </div>
            ) : null}
          </form>
        </section>

        <section className="shell-panel flex min-h-0 flex-col overflow-hidden rounded-[28px]">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/70 bg-[linear-gradient(180deg,hsl(var(--surface-soft)/0.36),transparent)] px-5 py-4">
            <div>
              <div className="text-base font-semibold text-foreground">Search results</div>
              {typeof totalAvailablePages === 'number' && totalAvailablePages > 0 ? (
                <div className="mt-1 text-xs text-muted-foreground">
                  TradingView reports {totalAvailablePages} page{totalAvailablePages === 1 ? '' : 's'}
                  {typeof totalAvailableResults === 'number'
                    ? ` (${totalAvailableResults} results)`
                    : ''}
                  {' '}for this query.
                </div>
              ) : null}
            </div>
            <div className="rounded-full border border-border/70 bg-[hsl(var(--surface-soft)/0.45)] px-3 py-1.5 text-xs text-muted-foreground">
              {searchResults.length} loaded
              {loadedPages > 0 ? ` • ${loadedPages} page${loadedPages === 1 ? '' : 's'}` : ''}
              {typeof totalAvailablePages === 'number' && totalAvailablePages > 0
                ? ` of ${totalAvailablePages}`
                : ''}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto px-5 py-5">
            {searchResults.length === 0 ? (
              <div className="flex h-full min-h-[320px] items-center justify-center rounded-[24px] border border-dashed border-border/80 bg-[radial-gradient(circle_at_top,hsl(var(--primary)/0.12),transparent_60%)] px-6 text-center">
                <div>
                  {searching ? (
                    <>
                      <div className="flex items-center justify-center">
                        <RefreshCw size={22} className="animate-spin text-[hsl(var(--primary)/0.9)]" />
                      </div>
                      <div className="mt-4 text-lg font-semibold text-foreground">
                        Loading TradingView results
                      </div>
                      <div className="mt-2 max-w-xl text-sm leading-6 text-muted-foreground">
                        Fetching public TradingView scripts for the current search.
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="text-lg font-semibold text-foreground">No strategies loaded yet</div>
                      <div className="mt-2 max-w-xl text-sm leading-6 text-muted-foreground">
                        Run a search to load public TradingView scripts.
                      </div>
                    </>
                  )}
                </div>
              </div>
            ) : (
              <div className="grid gap-4">
                {searchResults.map((item) => {
                  const importedItem = importsByExternalId.get(item.external_id) ?? null
                  const isImported = Boolean(importedItem)
                  const importedStrategyId = importedItem?.strategy_id ?? null
                  const isImporting = importingState?.externalId === item.external_id
                  const importMode = isImporting ? importingState?.mode ?? null : null
                  const isChecking = isCompileCheckActive(importedItem?.engine_last_status)

                  return (
                    <article
                      key={item.external_id}
                      className="overflow-hidden rounded-[24px] border border-border/70 bg-[linear-gradient(180deg,hsl(var(--surface-soft)/0.58),transparent)]"
                    >
                      <div className="grid gap-4 p-5 lg:grid-cols-[220px_minmax(0,1fr)]">
                        <div className="min-h-[188px] overflow-hidden rounded-[20px] border border-border/70 bg-[hsl(var(--surface-soft)/0.36)] lg:h-full lg:min-h-[220px]">
                          <TradingViewPreviewImage
                            src={item.preview_image_url}
                            alt={item.name}
                            onOpen={(src, alt) => setPreviewLightbox({ src, alt })}
                          />
                        </div>

                        <div className="min-w-0">
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div className="min-w-0">
                              <div className="truncate text-lg font-semibold text-foreground">
                                {item.name}
                              </div>
                              <div className="mt-1 text-sm text-muted-foreground">
                                {item.author_username || 'Unknown author'} - {item.script_type || 'strategy'}
                              </div>
                            </div>
                            <div className="flex flex-wrap gap-2">
                              {isImported ? (
                                <span className="rounded-full border border-[hsl(var(--primary)/0.24)] bg-[hsl(var(--surface-soft)/0.88)] px-3 py-1 text-[11px] font-medium text-[hsl(var(--primary)/0.92)]">
                                  Saved in DB
                                </span>
                              ) : null}
                              {importedItem?.engine_debug_required ? (
                                <span
                                  className="rounded-full border border-[hsl(var(--tv-red)/0.3)] bg-[hsl(var(--tv-red)/0.1)] px-3 py-1 text-[11px] font-medium text-destructive"
                                  title={importedItem.engine_last_error ?? 'Saved import still needs engine debugging.'}
                                >
                                  Engine issue
                                </span>
                              ) : null}
                              {isImported && isChecking ? (
                                <span className="rounded-full border border-[hsl(var(--primary)/0.24)] bg-[hsl(var(--primary)/0.1)] px-3 py-1 text-[11px] font-medium text-[hsl(var(--primary)/0.92)]">
                                  Checking...
                                </span>
                              ) : null}
                              <a
                                href={item.detail_url}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 rounded-full border border-border/75 px-3 py-1 text-[11px] font-medium text-muted-foreground transition hover:border-primary/25 hover:text-foreground"
                              >
                                Open page
                                <ExternalLink size={12} />
                              </a>
                            </div>
                          </div>

                          <div className="mt-3 flex flex-wrap gap-2 text-[11px] text-muted-foreground">
                            <span className="rounded-full border border-border/70 px-2 py-1">
                              <Heart size={11} className="mr-1 inline-block" />
                              {formatCount(item.likes_count)}
                            </span>
                            <span className="rounded-full border border-border/70 px-2 py-1">
                              <MessageSquare size={11} className="mr-1 inline-block" />
                              {formatCount(item.comments_count)}
                            </span>
                            <span className="rounded-full border border-border/70 px-2 py-1">
                              <Eye size={11} className="mr-1 inline-block" />
                              {formatCount(item.views_count)}
                            </span>
                            <span className="rounded-full border border-border/70 px-2 py-1">
                              Created {formatDate(item.source_created_at)}
                            </span>
                            <span className="rounded-full border border-border/70 px-2 py-1">
                              Updated {formatDate(item.source_updated_at || item.source_created_at)}
                            </span>
                          </div>

                          {item.description ? (
                            <p className="mt-4 line-clamp-4 text-sm leading-7 text-muted-foreground">
                              {item.description}
                            </p>
                          ) : (
                            <p className="mt-4 text-sm leading-7 text-muted-foreground">
                              TradingView did not expose a description preview for this publication.
                            </p>
                          )}

                          <div className="mt-5 flex flex-wrap justify-start gap-2">
                            <Button
                              variant="secondary"
                              size="sm"
                              onClick={() => void handleImport(item, 'library')}
                              disabled={isImporting}
                            >
                              {isImporting ? (
                                <RefreshCw size={14} className="animate-spin" />
                              ) : (
                                <Download size={14} />
                              )}
                              {importMode === 'library'
                                ? isImported
                                  ? 'Refreshing import'
                                  : 'Importing'
                                : isImported
                                  ? 'Refresh import'
                                  : 'Import'}
                            </Button>
                            <Button
                              variant="primary"
                              size="sm"
                              onClick={() =>
                                importedStrategyId
                                  ? void openStrategyInStudio(importedStrategyId)
                                  : void handleImport(item, 'studio')
                              }
                              disabled={isImporting}
                            >
                              {isImporting && importMode === 'studio' ? (
                                <RefreshCw size={14} className="animate-spin" />
                              ) : isImported ? (
                                <Eye size={14} />
                              ) : (
                                <Download size={14} />
                              )}
                              {isImported
                                ? 'Open in Studio'
                                : importMode === 'studio'
                                  ? 'Importing to Studio'
                                  : 'Import to Studio'}
                            </Button>
                          </div>
                        </div>
                      </div>
                    </article>
                  )
                })}

                <div className="flex flex-col items-center gap-3 pt-2">
                  {canLoadMore ? (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={handleLoadMore}
                      disabled={loadingMore || searching}
                    >
                      {loadingMore ? (
                        <RefreshCw size={14} className="animate-spin" />
                      ) : (
                        <Search size={14} />
                      )}
                      Load next page
                    </Button>
                  ) : (
                    <div className="text-xs text-muted-foreground">
                      All currently available pages are loaded.
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </section>
      </div>

      <Modal
        open={Boolean(previewLightbox)}
        onClose={() => setPreviewLightbox(null)}
        ariaLabel={previewLightbox ? `Preview for ${previewLightbox.alt}` : 'TradingView preview'}
        overlayClassName="bg-[hsl(var(--shadow)/0.82)] p-4"
        panelClassName="max-h-[92vh] w-full max-w-6xl overflow-hidden rounded-[28px] border border-border/70 bg-[hsl(var(--surface)/0.96)]"
      >
        {previewLightbox ? (
          <div className="flex max-h-[92vh] flex-col">
            <div className="flex items-center justify-between gap-3 border-b border-border/70 px-5 py-4">
              <div className="min-w-0">
                <div className="truncate text-sm font-semibold text-foreground">
                  {previewLightbox.alt}
                </div>
                <div className="text-xs text-muted-foreground">TradingView preview</div>
              </div>
              <Button variant="secondary" size="sm" onClick={() => setPreviewLightbox(null)}>
                Close
              </Button>
            </div>
            <div className="flex-1 overflow-auto bg-[radial-gradient(circle_at_top,hsl(var(--primary)/0.12),transparent_58%)] p-4">
              <img
                src={previewLightbox.src}
                alt={previewLightbox.alt}
                className="mx-auto block max-h-[78vh] w-auto max-w-full rounded-[20px] border border-border/60 object-contain shadow-[0_24px_60px_hsl(var(--shadow)/0.36)]"
                referrerPolicy="no-referrer"
              />
            </div>
          </div>
        ) : null}
      </Modal>
    </main>
  )
}
