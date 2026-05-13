import { useCallback, useEffect, useMemo, useState } from 'react'
import { shallow } from 'zustand/shallow'
import {
  api,
  type TradingViewImportedScript,
  type TradingViewSearchItem,
  type TradingViewSearchResponse,
} from '../../../lib/api'
import {
  loadScript,
  type SavedScriptListItem,
  toScriptListItem,
  toScriptListItems,
  upsertCachedScript,
} from '../../../lib/scriptCatalog'
import { useAppStore } from '../../../store/appStore'
import {
  TRADINGVIEW_MAX_PAGES,
  TRADINGVIEW_PAGE_SIZE,
  isCompileCheckActive,
  type ImportActionMode,
  type TradingViewScriptType,
  type TradingViewSortMode,
} from './tradingViewLibraryModel'
import {
  loadTradingViewLibraryImportsCache,
  loadTradingViewLibrarySearchCache,
  saveTradingViewLibraryImportsCache,
  saveTradingViewLibrarySearchCache,
  type TradingViewLibraryCachedSearch,
} from './tradingViewLibraryCache'

type UseTradingViewLibraryControllerArgs = {
  onOpenStudio?: (scriptId?: string | null) => void
}

export function useTradingViewLibraryController({
  onOpenStudio,
}: UseTradingViewLibraryControllerArgs) {
  const {
    scripts,
    setScripts,
    setCurrentScript,
    setCode,
  } = useAppStore(
    (state) => ({
      scripts: state.scripts,
      setScripts: state.setScripts,
      setCurrentScript: state.setCurrentScript,
      setCode: state.setCode,
    }),
    shallow,
  )

  const [query, setQuery] = useState('strategy')
  const [scriptType, setScriptType] = useState<TradingViewScriptType>('strategy')
  const [sortMode, setSortMode] = useState<TradingViewSortMode>('default')
  const [searchResults, setSearchResults] = useState<TradingViewSearchItem[]>([])
  const [totalAvailableResults, setTotalAvailableResults] = useState<number | null>(null)
  const [totalAvailablePages, setTotalAvailablePages] = useState<number | null>(null)
  const [imports, setImports] = useState<TradingViewImportedScript[]>(
    () => loadTradingViewLibraryImportsCache(),
  )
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

  const importsByExternalId = useMemo(
    () => new Map(imports.map((item) => [item.external_id, item])),
    [imports],
  )

  const applySearchResponse = useCallback((
    response: TradingViewSearchResponse,
    targetPages: number,
    previousCount: number,
  ) => {
    const isLoadMore = targetPages > 1
    setSearchResults(response.items)
    setLoadedPages(targetPages)
    setTotalAvailableResults(response.total_available_results ?? null)
    setTotalAvailablePages(response.total_available_pages ?? null)
    const filledRequestedWindow =
      response.items.length >= Math.min(targetPages * TRADINGVIEW_PAGE_SIZE, 200)
    const grew = response.items.length > previousCount
    setCanLoadMore(
      response.total_available_pages
        ? targetPages < Math.min(response.total_available_pages, TRADINGVIEW_MAX_PAGES)
        : targetPages < TRADINGVIEW_MAX_PAGES && filledRequestedWindow && (!isLoadMore || grew),
    )
  }, [])

  const hydrateSearchFromCache = useCallback((): TradingViewLibraryCachedSearch | null => {
    const cached = loadTradingViewLibrarySearchCache({
      query,
      scriptType,
      sortMode,
    })
    if (!cached) return null
    applySearchResponse(cached.response, cached.loadedPages, 0)
    return cached
  }, [applySearchResponse, query, scriptType, sortMode])

  const upsertImportedItem = useCallback((item: TradingViewImportedScript) => {
    setImports((current) => {
      const index = current.findIndex((candidate) => candidate.script_id === item.script_id)
      if (index >= 0) {
        const next = [...current]
        next[index] = item
        saveTradingViewLibraryImportsCache(next)
        return next
      }

      const externalIndex = current.findIndex((candidate) => candidate.external_id === item.external_id)
      if (externalIndex >= 0) {
        const next = [...current]
        next[externalIndex] = item
        saveTradingViewLibraryImportsCache(next)
        return next
      }

      const next = [item, ...current]
      saveTradingViewLibraryImportsCache(next)
      return next
    })
  }, [])

  const fetchImports = useCallback(async () => {
    const response = await api.tradingviewListImports()
    setImports(response.items)
    saveTradingViewLibraryImportsCache(response.items)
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

  const runSearch = useCallback(async (
    targetPages = 1,
    previousCount = 0,
    options: { silent?: boolean } = {},
  ) => {
    const isLoadMore = targetPages > 1
    if (!options.silent) {
      if (isLoadMore) {
        setLoadingMore(true)
      } else {
        setSearching(true)
      }
    }
    setWorkspaceError(null)
    try {
      const normalizedQuery = query.trim() || 'strategy'
      const response = await api.tradingviewSearch({
        query: normalizedQuery,
        pages: Math.max(1, targetPages),
        limit: 200,
        script_type: scriptType,
        sort: sortMode,
      })
      applySearchResponse(response, targetPages, previousCount)
      saveTradingViewLibrarySearchCache({
        query: normalizedQuery,
        scriptType,
        sortMode,
        pages: targetPages,
        limit: 200,
      }, response)
      setSearchInitialized(true)
    } catch (error) {
      if (!options.silent) {
        setWorkspaceError(
          error instanceof Error ? error.message : 'Failed to search TradingView scripts.',
        )
      }
      setSearchInitialized(true)
    } finally {
      if (!options.silent) {
        if (isLoadMore) {
          setLoadingMore(false)
        } else {
          setSearching(false)
        }
      }
    }
  }, [applySearchResponse, query, scriptType, sortMode])

  useEffect(() => {
    void refreshImports()
  }, [refreshImports])

  useEffect(() => {
    if (searchInitialized) return
    const cached = hydrateSearchFromCache()
    if (cached) {
      setSearchInitialized(true)
      if (!cached.fresh) {
        void runSearch(cached.loadedPages, cached.response.items.length, { silent: true })
      }
      return
    }
    void runSearch()
  }, [hydrateSearchFromCache, runSearch, searchInitialized])

  const openScriptInStudio = useCallback(
    async (scriptId: string) => {
      const cached = scripts.find((script) => script.id === scriptId)
      if (cached?.code) {
        setCurrentScript(cached)
        setCode(cached.code)
        onOpenStudio?.(scriptId)
        return
      }

      const script = await loadScript(scriptId)
      setScripts(toScriptListItems(upsertCachedScript(script)))
      setCurrentScript(toScriptListItem(script))
      setCode(script.code)
      onOpenStudio?.(script.id)
    },
    [onOpenStudio, scripts, setCode, setCurrentScript, setScripts],
  )

  const openLoadedScriptInStudio = useCallback(
    (script: SavedScriptListItem) => {
      setCurrentScript(script)
      if (script.code) {
        setCode(script.code)
      }
      onOpenStudio?.(script.id)
    },
    [onOpenStudio, setCode, setCurrentScript],
  )

  const waitForImportCheck = useCallback(
    async (scriptId: string, externalId: string) => {
      for (let attempt = 0; attempt < 10; attempt += 1) {
        const items = await fetchImports()
        const imported =
          items.find((candidate) => candidate.script_id === scriptId) ??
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
        setScripts(toScriptListItems(upsertCachedScript(response.script)))
        upsertImportedItem(response.source_metadata)

        if (response.queued_compile) {
          void waitForImportCheck(response.script.id, item.external_id).catch(() => {})
        } else {
          void fetchImports().catch(() => {})
        }

        if (mode === 'studio') {
          openLoadedScriptInStudio(toScriptListItem(response.script))
        }
      } catch (error) {
        setWorkspaceError(
          error instanceof Error ? error.message : 'Failed to import TradingView script.',
        )
      } finally {
        setImportingState(null)
      }
    },
    [fetchImports, openLoadedScriptInStudio, setScripts, upsertImportedItem, waitForImportCheck],
  )

  const handleSearchSubmit = useCallback(
    (event?: React.FormEvent<HTMLFormElement>) => {
      event?.preventDefault()
      const cached = hydrateSearchFromCache()
      if (cached) {
        setSearchInitialized(true)
        void runSearch(cached.loadedPages, cached.response.items.length, { silent: true })
        return
      }
      void runSearch()
    },
    [hydrateSearchFromCache, runSearch],
  )

  const handleLoadMore = useCallback(() => {
    if (loadingMore || searching || !canLoadMore) return
    void runSearch(loadedPages + 1, searchResults.length)
  }, [canLoadMore, loadedPages, loadingMore, runSearch, searchResults.length, searching])

  return {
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
  }
}
