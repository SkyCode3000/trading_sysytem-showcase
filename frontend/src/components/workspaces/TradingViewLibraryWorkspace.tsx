import { useState } from 'react'
import TradingViewLibraryPreviewLightbox from './tradingViewLibrary/TradingViewLibraryPreviewLightbox'
import TradingViewLibraryResultsPanel from './tradingViewLibrary/TradingViewLibraryResultsPanel'
import TradingViewLibrarySearchPanel from './tradingViewLibrary/TradingViewLibrarySearchPanel'
import type { TradingViewPreviewLightboxState } from './tradingViewLibrary/tradingViewLibraryModel'
import { useTradingViewLibraryController } from './tradingViewLibrary/useTradingViewLibraryController'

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
    loadingImports,
    loadingMore,
    openScriptInStudio,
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
  const [previewLightbox, setPreviewLightbox] = useState<TradingViewPreviewLightboxState>(null)

  return (
    <main className="flex-1 overflow-hidden px-4 pb-4">
      <div className="grid h-full min-h-0 gap-4 xl:grid-cols-[360px_minmax(0,1fr)]">
        <TradingViewLibrarySearchPanel
          query={query}
          scriptType={scriptType}
          sortMode={sortMode}
          searching={searching}
          loadingMore={loadingMore}
          loadingImports={loadingImports}
          workspaceError={workspaceError}
          onQueryChange={setQuery}
          onScriptTypeChange={setScriptType}
          onSortModeChange={setSortMode}
          onSearchSubmit={handleSearchSubmit}
          onRefreshImports={refreshImports}
        />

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
      </div>

      <TradingViewLibraryPreviewLightbox
        preview={previewLightbox}
        onClose={() => setPreviewLightbox(null)}
      />
    </main>
  )
}
