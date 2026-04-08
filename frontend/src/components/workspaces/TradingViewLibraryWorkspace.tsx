import { useCallback, useDeferredValue, useEffect, useMemo, useState } from 'react'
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

type TradingViewLibraryWorkspaceProps = {
  onOpenStudio?: () => void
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

export default function TradingViewLibraryWorkspace({
  onOpenStudio,
}: TradingViewLibraryWorkspaceProps) {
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
  const [pages, setPages] = useState('1')
  const [limit, setLimit] = useState('24')
  const [searchResults, setSearchResults] = useState<TradingViewSearchItem[]>([])
  const [imports, setImports] = useState<TradingViewImportedStrategy[]>([])
  const [searchUrl, setSearchUrl] = useState<string | null>(null)
  const [searching, setSearching] = useState(false)
  const [loadingImports, setLoadingImports] = useState(false)
  const [importingId, setImportingId] = useState<string | null>(null)
  const [workspaceError, setWorkspaceError] = useState<string | null>(null)
  const [searchInitialized, setSearchInitialized] = useState(false)
  const deferredQuery = useDeferredValue(query.trim().toLowerCase())

  const importedByExternalId = useMemo(
    () => new Set(imports.map((item) => item.external_id)),
    [imports],
  )

  const visibleImports = useMemo(() => {
    if (!deferredQuery) return imports
    return imports.filter((item) => {
      const haystack = [
        item.remote_name,
        item.strategy_name,
        item.author_username ?? '',
        item.description ?? '',
      ]
        .join(' ')
        .toLowerCase()
      return haystack.includes(deferredQuery)
    })
  }, [deferredQuery, imports])

  const refreshImports = useCallback(async () => {
    setLoadingImports(true)
    try {
      const response = await api.tradingviewListImports()
      setImports(response.items)
    } catch (error) {
      setWorkspaceError(
        error instanceof Error ? error.message : 'Failed to load imported TradingView scripts.',
      )
    } finally {
      setLoadingImports(false)
    }
  }, [])

  const runSearch = useCallback(async () => {
    setSearching(true)
    setWorkspaceError(null)
    try {
      const response = await api.tradingviewSearch({
        query: query.trim() || 'strategy',
        pages: Math.max(1, Number.parseInt(pages, 10) || 1),
        limit: Math.max(1, Number.parseInt(limit, 10) || 24),
        script_type: 'strategy',
      })
      setSearchResults(response.items)
      setSearchUrl(response.search_url)
      setSearchInitialized(true)
    } catch (error) {
      setWorkspaceError(
        error instanceof Error ? error.message : 'Failed to search TradingView strategies.',
      )
      setSearchInitialized(true)
    } finally {
      setSearching(false)
    }
  }, [limit, pages, query])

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

  const handleImport = useCallback(
    async (item: TradingViewSearchItem) => {
      setImportingId(item.external_id)
      setWorkspaceError(null)
      try {
        const response = await api.tradingviewImport({
          detail_url: item.detail_url,
          search_item: item.raw_search_item,
        })
        setStrategies(toStrategyListItems(upsertCachedStrategy(response.strategy)))
        await refreshImports()
        await openStrategyInStudio(response.strategy.id)
      } catch (error) {
        setWorkspaceError(
          error instanceof Error ? error.message : 'Failed to import TradingView script.',
        )
      } finally {
        setImportingId(null)
      }
    },
    [openStrategyInStudio, refreshImports, setStrategies],
  )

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
              Search open TradingView strategies, import them into the local strategy library, and
              keep provider metadata in the database alongside the saved script.
            </p>
          </div>

          <div className="space-y-4 px-5 py-5">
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
                  Pages
                </label>
                <Input
                  type="number"
                  min={1}
                  max={10}
                  value={pages}
                  onChange={(event) => setPages(event.target.value)}
                />
              </div>
              <div>
                <label className="mb-2 block text-xs font-medium uppercase tracking-[0.14em] text-muted-foreground">
                  Limit
                </label>
                <Input
                  type="number"
                  min={1}
                  max={200}
                  value={limit}
                  onChange={(event) => setLimit(event.target.value)}
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <Button
                variant="primary"
                size="sm"
                onClick={() => void runSearch()}
                disabled={searching}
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

            <div className="rounded-[20px] border border-border/70 bg-[hsl(var(--surface-soft)/0.42)] px-4 py-3 text-xs leading-5 text-muted-foreground">
              Metadata persisted in DB includes description, author, likes, comments, views,
              original links, script ids, raw TradingView payloads and source access. Download count
              is reserved too, but stays empty unless TradingView exposes it publicly.
            </div>

            {workspaceError ? (
              <div className="rounded-[20px] border border-[hsl(var(--tv-red)/0.3)] bg-[hsl(var(--tv-red)/0.1)] px-4 py-3 text-sm text-destructive">
                {workspaceError}
              </div>
            ) : null}
          </div>

          <div className="min-h-0 flex-1 border-t border-border/70 px-5 py-4">
            <div className="mb-3 flex items-center justify-between gap-3">
              <div>
                <div className="text-sm font-semibold text-foreground">Saved imports</div>
                <div className="text-xs text-muted-foreground">
                  {visibleImports.length} shown from {imports.length} saved TradingView imports
                </div>
              </div>
            </div>

            <div className="flex h-full min-h-0 flex-col gap-3 overflow-y-auto pr-1">
              {visibleImports.length === 0 ? (
                <div className="rounded-[22px] border border-dashed border-border/80 bg-[hsl(var(--surface-soft)/0.24)] px-4 py-5 text-sm text-muted-foreground">
                  Imported strategies will appear here after the first successful import.
                </div>
              ) : (
                visibleImports.map((item) => (
                  <article
                    key={item.strategy_id}
                    className="rounded-[22px] border border-border/70 bg-[linear-gradient(180deg,hsl(var(--surface-soft)/0.54),transparent)] px-4 py-4"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="truncate text-sm font-semibold text-foreground">
                          {item.remote_name}
                        </div>
                        <div className="mt-1 text-xs text-muted-foreground">
                          {item.author_username || 'Unknown author'} · local v{item.strategy_version}
                        </div>
                      </div>
                      <Button
                        variant="secondary"
                        size="xs"
                        onClick={() => void openStrategyInStudio(item.strategy_id)}
                      >
                        Open
                      </Button>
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
                    </div>

                    {item.description ? (
                      <p className="mt-3 line-clamp-3 text-sm leading-6 text-muted-foreground">
                        {item.description}
                      </p>
                    ) : null}

                    <div className="mt-3 flex items-center justify-between gap-3 text-xs text-muted-foreground">
                      <span>Source updated {formatDate(item.source_updated_at || item.source_created_at)}</span>
                      <a
                        href={item.detail_url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-[hsl(var(--primary)/0.9)] hover:underline"
                      >
                        TradingView
                        <ExternalLink size={12} />
                      </a>
                    </div>
                  </article>
                ))
              )}
            </div>
          </div>
        </section>

        <section className="shell-panel flex min-h-0 flex-col overflow-hidden rounded-[28px]">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/70 bg-[linear-gradient(180deg,hsl(var(--surface-soft)/0.36),transparent)] px-5 py-4">
            <div>
              <div className="text-base font-semibold text-foreground">Search results</div>
              <div className="text-xs text-muted-foreground">
                {searchUrl ? `Source: ${searchUrl}` : 'Search public TradingView strategy pages'}
              </div>
            </div>
            <div className="rounded-full border border-border/70 bg-[hsl(var(--surface-soft)/0.45)] px-3 py-1.5 text-xs text-muted-foreground">
              {searchResults.length} strategies
            </div>
          </div>

          <div className="flex-1 overflow-y-auto px-5 py-5">
            {searchResults.length === 0 ? (
              <div className="flex h-full min-h-[320px] items-center justify-center rounded-[24px] border border-dashed border-border/80 bg-[radial-gradient(circle_at_top,hsl(var(--primary)/0.12),transparent_60%)] px-6 text-center">
                <div>
                  <div className="text-lg font-semibold text-foreground">No strategies loaded yet</div>
                  <div className="mt-2 max-w-xl text-sm leading-6 text-muted-foreground">
                    Run a search to pull public TradingView strategy publications. Import saves the
                    Pine source into the normal strategy library and persists provider metadata in
                    PostgreSQL.
                  </div>
                </div>
              </div>
            ) : (
              <div className="grid gap-4">
                {searchResults.map((item) => {
                  const isImported = importedByExternalId.has(item.external_id)
                  const isImporting = importingId === item.external_id

                  return (
                    <article
                      key={item.external_id}
                      className="overflow-hidden rounded-[24px] border border-border/70 bg-[linear-gradient(180deg,hsl(var(--surface-soft)/0.58),transparent)]"
                    >
                      <div className="grid gap-4 p-5 lg:grid-cols-[minmax(0,1fr)_180px]">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div className="min-w-0">
                              <div className="truncate text-lg font-semibold text-foreground">
                                {item.name}
                              </div>
                              <div className="mt-1 text-sm text-muted-foreground">
                                {item.author_username || 'Unknown author'} · {item.script_type || 'strategy'}
                              </div>
                            </div>
                            <div className="flex flex-wrap gap-2">
                              {isImported ? (
                                <span className="rounded-full border border-[hsl(var(--primary)/0.24)] bg-[hsl(var(--surface-soft)/0.88)] px-3 py-1 text-[11px] font-medium text-[hsl(var(--primary)/0.92)]">
                                  Saved in DB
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

                          <div className="mt-5 flex flex-wrap gap-2">
                            <Button
                              variant="primary"
                              size="sm"
                              onClick={() => void handleImport(item)}
                              disabled={isImporting}
                            >
                              {isImporting ? (
                                <RefreshCw size={14} className="animate-spin" />
                              ) : (
                                <Download size={14} />
                              )}
                              {isImported ? 'Refresh import' : 'Import to Studio'}
                            </Button>
                          </div>
                        </div>

                        <div className="overflow-hidden rounded-[20px] border border-border/70 bg-[hsl(var(--surface-soft)/0.36)]">
                          {item.preview_image_url ? (
                            <img
                              src={item.preview_image_url}
                              alt={item.name}
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <div className="flex h-full min-h-[132px] items-center justify-center bg-[radial-gradient(circle_at_top,hsl(var(--primary)/0.14),transparent_65%)] px-4 text-center text-xs text-muted-foreground">
                              Preview image unavailable
                            </div>
                          )}
                        </div>
                      </div>
                    </article>
                  )
                })}
              </div>
            )}
          </div>
        </section>
      </div>
    </main>
  )
}
