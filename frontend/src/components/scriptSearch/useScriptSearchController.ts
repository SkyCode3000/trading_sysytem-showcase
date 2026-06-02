import { useEffect, useState } from 'react'
import { api } from '../../lib/api'
import { upsertCachedScript } from '../../lib/scriptCatalog'
import { readRecentScriptIds, rememberRecentScript } from './scriptSearchStorage'
import type {
  ScriptCatalogScope,
  ScriptKindFilter,
  ScriptOption,
  ScriptSelectMeta,
  ScriptSelectableKind,
} from './scriptSearchModel'
import useScriptCompileDiagnostics from './useScriptCompileDiagnostics'
import useScriptSearchCatalog from './useScriptSearchCatalog'
import useScriptSearchViewport from './useScriptSearchViewport'

type UseScriptSearchControllerParams = {
  open: boolean
  scripts: ScriptOption[]
  activeScriptId: string | null
  onSelect: (scriptId: string, script?: ScriptOption, meta?: ScriptSelectMeta) => void
  onClose: () => void
  onOpenLibrary?: () => void
  allowLibrary: boolean
  showDiagnostics: boolean
  showQualityFilter: boolean
  allowedKinds?: readonly ScriptSelectableKind[]
  defaultKindFilter: ScriptKindFilter
}

export default function useScriptSearchController({
  open,
  scripts,
  activeScriptId,
  onSelect,
  onClose,
  onOpenLibrary,
  allowLibrary,
  showDiagnostics,
  showQualityFilter,
  allowedKinds,
  defaultKindFilter,
}: UseScriptSearchControllerParams) {
  const catalog = useScriptSearchCatalog({
    open,
    scripts,
    activeScriptId,
    allowLibrary,
    showQualityFilter,
    allowedKinds,
    defaultKindFilter,
  })
  const viewport = useScriptSearchViewport({
    open,
    catalogScope: catalog.catalogScope,
    kindFilter: catalog.kindFilter,
    normalizedQuery: catalog.normalizedQuery,
    selectedLibraryFamilyKey: catalog.selectedLibraryFamilyKey,
    viewMode: catalog.viewMode,
    visibleScripts: catalog.visibleScripts,
  })
  const diagnostics = useScriptCompileDiagnostics({
    open: open && showDiagnostics,
    diagnosticScripts: viewport.diagnosticScripts,
    visibleScripts: catalog.visibleScripts,
  })
  const [importingScriptId, setImportingScriptId] = useState<string | null>(null)
  const [importError, setImportError] = useState<string | null>(null)

  useEffect(() => {
    if (open) setImportError(null)
  }, [open])

  const handleSelect = async (script: ScriptOption) => {
    if (catalog.catalogScope === 'library') {
      if (!allowLibrary) return
      setImportingScriptId(script.id)
      setImportError(null)
      try {
        const imported = await api.importLibraryScript(script.id)
        upsertCachedScript(imported)
        rememberRecentScript(imported.id)
        catalog.setRecentScriptIds(readRecentScriptIds())
        onSelect(imported.id, imported, {
          importedFromLibrary: true,
          sourceScriptId: script.id,
        })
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
    catalog.setRecentScriptIds(readRecentScriptIds())
    onSelect(scriptId, script, { importedFromLibrary: false })
    onClose()
  }

  const handleCatalogScopeChange = (nextScope: ScriptCatalogScope) => {
    if (nextScope === 'library' && !allowLibrary) return
    catalog.handleCatalogScopeChange(nextScope)
    setImportError(null)
  }

  const handleOpenLibrary = () => {
    onOpenLibrary?.()
    onClose()
  }

  const openLibraryHandler = onOpenLibrary ? handleOpenLibrary : undefined

  return {
    headerProps: {
      catalogCount: catalog.catalogCount,
      catalogScope: catalog.catalogScope,
      onOpenLibrary: openLibraryHandler,
      onViewModeChange: catalog.updateViewMode,
      showDiagnostics,
      viewMode: showDiagnostics ? catalog.viewMode : 'compact',
    },
    filterProps: {
      catalogCount: catalog.catalogCount,
      catalogScope: catalog.catalogScope,
      inputRef: viewport.inputRef,
      kindCounts: catalog.kindCounts,
      kindFilter: catalog.kindFilter,
      kindFilterOptions: catalog.kindFilterOptions,
      qualityFilter: catalog.qualityFilter,
      qualityFilterOptions: catalog.qualityFilterOptions,
      allowLibrary,
      showQualityFilter,
      libraryGroups: catalog.libraryGroups,
      libraryGroupsError: catalog.libraryGroupsError,
      libraryGroupsLoading: catalog.libraryGroupsLoading,
      normalizedAllowedKindCount: catalog.normalizedAllowedKindCount,
      onCatalogScopeChange: handleCatalogScopeChange,
      onKindFilterChange: catalog.setKindFilter,
      onQualityFilterChange: catalog.setQualityFilter,
      onLibraryFamilySelect: catalog.setSelectedLibraryFamilyKey,
      onQueryChange: catalog.setQuery,
      query: catalog.query,
      selectedLibraryFamilyKey: catalog.selectedLibraryFamilyKey,
    },
    resultsProps: {
      activeScriptId,
      catalogScope: catalog.catalogScope,
      compileStatusById: diagnostics.compileStatusById,
      compileStatusError: diagnostics.compileStatusError,
      compileStatusLoading: showDiagnostics && diagnostics.compileStatusLoading,
      showDiagnostics,
      importingScriptId,
      importError,
      isLoadingScripts: catalog.isLoadingScripts,
      libraryGroupByScriptId: catalog.libraryGroupByScriptId,
      listRef: viewport.listRef,
      onOpenLibrary: openLibraryHandler,
      onScrollTopChange: viewport.setScrollTop,
      onSelect: (selectedScript: ScriptOption) => void handleSelect(selectedScript),
      recentRank: catalog.recentRank,
      resultLabel: catalog.resultLabel,
      rowHeight: viewport.rowHeight,
      scriptLoadError: catalog.scriptLoadError,
      visibleScripts: catalog.visibleScripts,
      virtualWindow: viewport.virtualWindow,
      viewMode: showDiagnostics ? catalog.viewMode : 'compact',
    },
  }
}
