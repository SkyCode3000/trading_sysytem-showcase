import { useState } from 'react'
import {
  Download,
  ExternalLink,
  Eye,
  Heart,
  MessageSquare,
  RefreshCw,
  Search,
} from 'lucide-react'
import Button from '../ui/Button'
import Input from '../ui/Input'
import Modal from '../ui/Modal'
import Select from '../ui/Select'
import { TradingViewPreviewImage } from './tradingViewLibrary/TradingViewPreviewImage'
import {
  formatCount,
  formatDate,
  isCompileCheckActive,
  type TradingViewScriptType,
  type TradingViewSortMode,
} from './tradingViewLibrary/tradingViewLibraryModel'
import { useTradingViewLibraryController } from './tradingViewLibrary/useTradingViewLibraryController'

type TradingViewLibraryWorkspaceProps = {
  onOpenStudio?: () => void
}

export default function TradingViewLibraryWorkspace({
  onOpenStudio,
}: TradingViewLibraryWorkspaceProps) {
  const {
    canLoadMore,
    handleImport,
    handleLoadMore,
    handleSearchSubmit,
    importingState,
    importsByExternalId,
    loadedPages,
    loadingImports,
    loadingMore,
    openStrategyInStudio,
    query,
    refreshImports,
    scriptType,
    searchResults,
    searching,
    setQuery,
    setScriptType,
    setSortMode,
    sortMode,
    totalAvailablePages,
    totalAvailableResults,
    workspaceError,
  } = useTradingViewLibraryController({ onOpenStudio })
  const [previewLightbox, setPreviewLightbox] = useState<{ src: string; alt: string } | null>(null)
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
                      event.target.value as TradingViewScriptType,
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
                  onChange={(event) => setSortMode(event.target.value as TradingViewSortMode)}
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
