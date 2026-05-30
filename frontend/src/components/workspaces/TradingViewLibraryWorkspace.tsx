import { FileSearch, SlidersHorizontal } from 'lucide-react'
import { useState } from 'react'
import { useResponsiveLayout } from '../../lib/responsiveLayout'
import { cn } from '../../lib/cn'
import { useGlobalErrorBridge } from '../../lib/useGlobalErrorBridge'
import AdaptivePaneTabs, { type AdaptivePaneTabItem } from '../ui/AdaptivePaneTabs'
import TradingViewLibraryPreviewLightbox from './tradingViewLibrary/TradingViewLibraryPreviewLightbox'
import TradingViewLibraryResultsPanel from './tradingViewLibrary/TradingViewLibraryResultsPanel'
import TradingViewLibrarySearchPanel from './tradingViewLibrary/TradingViewLibrarySearchPanel'
import type { TradingViewPreviewLightboxState } from './tradingViewLibrary/tradingViewLibraryModel'
import { useTradingViewLibraryController } from './tradingViewLibrary/useTradingViewLibraryController'

type TradingViewLibraryView = 'results' | 'filters'

type TradingViewLibraryWorkspaceProps = {
  onOpenStudio?: (scriptId?: string | null) => void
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
    loadingMore,
    openScriptInStudio,
    query,
    scriptType,
    searchResults,
    searching,
    setQuery,
    setWorkspaceError,
    setScriptType,
    setSortMode,
    sortMode,
    totalAvailablePages,
    totalAvailableResults,
    workspaceError,
  } = useTradingViewLibraryController({ onOpenStudio })
  const layout = useResponsiveLayout()
  const [compactView, setCompactView] = useState<TradingViewLibraryView>('results')
  const [previewLightbox, setPreviewLightbox] = useState<TradingViewPreviewLightboxState>(null)
  const compactTabs: AdaptivePaneTabItem<TradingViewLibraryView>[] = [
    { id: 'results', label: 'Results', icon: <FileSearch size={14} /> },
    { id: 'filters', label: 'Filters', icon: <SlidersHorizontal size={14} /> },
  ]

  useGlobalErrorBridge(workspaceError, () => setWorkspaceError(null))

  const searchPanel = (
    <TradingViewLibrarySearchPanel
      query={query}
      scriptType={scriptType}
      sortMode={sortMode}
      searching={searching}
      loadingMore={loadingMore}
      onQueryChange={setQuery}
      onScriptTypeChange={setScriptType}
      onSortModeChange={setSortMode}
      onSearchSubmit={handleSearchSubmit}
    />
  )

  const resultsPanel = (
    <TradingViewLibraryResultsPanel
      searchResults={searchResults}
      importsByExternalId={importsByExternalId}
      importingState={importingState}
      searching={searching}
      loadingMore={loadingMore}
      loadedPages={loadedPages}
      canLoadMore={canLoadMore}
      totalAvailablePages={totalAvailablePages}
      totalAvailableResults={totalAvailableResults}
      onLoadMore={handleLoadMore}
      onImport={handleImport}
      onOpenScriptInStudio={openScriptInStudio}
      onOpenPreview={(src, alt) => setPreviewLightbox({ src, alt })}
    />
  )

  return (
    <main className="flex-1 overflow-hidden px-3 pb-3 sm:px-4 sm:pb-4">
      <div className="flex h-full min-h-0 flex-col gap-3">
        {layout.isCompact ? (
          <AdaptivePaneTabs
            items={compactTabs}
            value={compactView}
            onChange={setCompactView}
            ariaLabel="TradingView library sections"
          />
        ) : null}

        <div className="grid min-h-0 flex-1 gap-4 xl:grid-cols-[320px_minmax(0,1fr)]">
          <div className={cn('min-h-0 [&>*]:h-full', layout.isCompact && compactView !== 'filters' && 'hidden xl:block')}>
            {searchPanel}
          </div>
          <div className={cn('min-h-0 [&>*]:h-full', layout.isCompact && compactView !== 'results' && 'hidden xl:block')}>
            {resultsPanel}
          </div>
        </div>
      </div>

      <TradingViewLibraryPreviewLightbox
        preview={previewLightbox}
        onClose={() => setPreviewLightbox(null)}
      />
    </main>
  )
}
