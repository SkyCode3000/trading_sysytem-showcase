import { RefreshCw, Search } from 'lucide-react'
import { useI18n } from '../../../i18n'
import type {
  TradingViewImportedScript,
  TradingViewSearchItem,
} from '../../../lib/api'
import Button from '../../ui/Button'
import type {
  ImportActionMode,
  TradingViewImportingState,
} from './tradingViewLibraryModel'
import TradingViewLibraryResultCard from './TradingViewLibraryResultCard'

interface TradingViewLibraryResultsPanelProps {
  searchResults: TradingViewSearchItem[]
  importsByExternalId: Map<string, TradingViewImportedScript>
  importingState: TradingViewImportingState
  searching: boolean
  loadingMore: boolean
  loadedPages: number
  canLoadMore: boolean
  totalAvailablePages: number | null
  totalAvailableResults: number | null
  onLoadMore: () => void
  onImport: (
    item: TradingViewSearchItem,
    mode: ImportActionMode,
  ) => Promise<TradingViewImportedScript | null | void> | TradingViewImportedScript | null | void
  onOpenScriptInStudio: (scriptId: string) => Promise<unknown> | void
  onOpenPreview: (src: string, alt: string) => void
}

export default function TradingViewLibraryResultsPanel({
  searchResults,
  importsByExternalId,
  importingState,
  searching,
  loadingMore,
  loadedPages,
  canLoadMore,
  totalAvailablePages,
  totalAvailableResults,
  onLoadMore,
  onImport,
  onOpenScriptInStudio,
  onOpenPreview,
}: TradingViewLibraryResultsPanelProps) {
  return (
    <section className="shell-panel flex min-h-0 flex-col overflow-hidden rounded-lg bg-[linear-gradient(180deg,hsl(var(--surface-soft)/0.18),transparent_28rem)]">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/70 px-4 py-3 sm:px-5 sm:py-4">
        <div>
          <div className="text-base font-semibold text-foreground">Results</div>
          {typeof totalAvailablePages === 'number' && totalAvailablePages > 0 ? (
            <div className="mt-1 text-xs text-muted-foreground">
              {totalAvailablePages} page{totalAvailablePages === 1 ? '' : 's'}
              {typeof totalAvailableResults === 'number'
                ? ` (${totalAvailableResults} results)`
                : ''}
            </div>
          ) : null}
        </div>
        <div className="rounded-full border border-border/70 bg-[hsl(var(--surface-soft)/0.45)] px-3 py-1.5 text-xs font-medium text-muted-foreground">
          {searchResults.length} loaded
          {loadedPages > 0 ? ` - ${loadedPages} page${loadedPages === 1 ? '' : 's'}` : ''}
          {typeof totalAvailablePages === 'number' && totalAvailablePages > 0
            ? ` of ${totalAvailablePages}`
            : ''}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-3 py-3 sm:px-5 sm:py-5">
        {searchResults.length === 0 ? (
          <TradingViewLibraryResultsEmptyState searching={searching} />
        ) : (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,300px),1fr))] gap-4 2xl:grid-cols-[repeat(auto-fill,minmax(min(100%,360px),1fr))]">
            {searchResults.map((item) => (
              <TradingViewLibraryResultCard
                key={item.external_id}
                item={item}
                importedItem={importsByExternalId.get(item.external_id) ?? null}
                importingState={importingState}
                onImport={onImport}
                onOpenScriptInStudio={onOpenScriptInStudio}
                onOpenPreview={onOpenPreview}
              />
            ))}

            <div className="col-span-full flex flex-col items-center gap-3 pt-2">
              {canLoadMore ? (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={onLoadMore}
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
  )
}

function TradingViewLibraryResultsEmptyState({ searching }: { searching: boolean }) {
  const { t } = useI18n()

  return (
    <div className="flex h-full min-h-[320px] items-center justify-center rounded-lg border border-dashed border-border/80 bg-[hsl(var(--surface-soft)/0.12)] px-6 text-center">
      <div>
        {searching ? (
          <>
            <div className="flex items-center justify-center">
              <RefreshCw size={22} className="animate-spin text-[hsl(var(--primary)/0.9)]" />
            </div>
            <div className="mt-4 text-lg font-semibold text-foreground">
              {t('tvLibrary.results.loadingTitle')}
            </div>
            <div className="mt-2 max-w-xl text-sm leading-6 text-muted-foreground">
              {t('tvLibrary.results.loadingCopy')}
            </div>
          </>
        ) : (
          <>
            <div className="text-lg font-semibold text-foreground">{t('tvLibrary.results.emptyTitle')}</div>
            <div className="mt-2 max-w-xl text-sm leading-6 text-muted-foreground">
              {t('tvLibrary.results.emptyCopy')}
            </div>
          </>
        )}
      </div>
    </div>
  )
}
