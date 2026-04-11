import { useCallback, useEffect, useMemo, useState } from 'react'
import { shallow } from 'zustand/shallow'
import {
  api,
  type TradingViewImportedStrategy,
  type TradingViewSearchItem,
} from '../../../lib/api'
import {
  loadScript,
  toScriptListItem,
  toScriptListItems,
  upsertCachedScript,
} from '../../../lib/strategyCatalog'
import { useAppStore } from '../../../store/appStore'
import {
  TRADINGVIEW_MAX_PAGES,
  TRADINGVIEW_PAGE_SIZE,
  isCompileCheckActive,
  type ImportActionMode,
  type TradingViewScriptType,
  type TradingViewSortMode,
} from './tradingViewLibraryModel'

type UseTradingViewLibraryControllerArgs = {
  onOpenStudio?: () => void
}

export function useTradingViewLibraryController({
  onOpenStudio,
}: UseTradingViewLibraryControllerArgs) {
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
  const [scriptType, setScriptType] = useState<TradingViewScriptType>('strategy')
  const [sortMode, setSortMode] = useState<TradingViewSortMode>('default')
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
        response.total_available_pages
          ? targetPages < Math.min(response.total_available_pages, TRADINGVIEW_MAX_PAGES)
          : targetPages < TRADINGVIEW_MAX_PAGES && filledRequestedWindow && (!isLoadMore || grew),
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
      if (cached?.code) {
        setCurrentStrategy(cached)
        setCode(cached.code)
        onOpenStudio?.()
        return
      }

      const script = await loadScript(strategyId)
      setStrategies(toScriptListItems(upsertCachedScript(script)))
      setCurrentStrategy(toScriptListItem(script))
      setCode(script.code)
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
        setStrategies(toScriptListItems(upsertCachedScript(response.strategy)))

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
  }
}
