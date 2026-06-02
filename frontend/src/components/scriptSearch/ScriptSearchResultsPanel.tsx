import { FolderInput } from 'lucide-react'
import type { Ref } from 'react'
import type { ScriptCompileStatus, StrategyScoutGroup } from '../../lib/api'
import { useI18n } from '../../i18n'
import { buildCompileSnapshot } from './scriptCompileSnapshot'
import type { ScriptSelectorViewMode } from './scriptSearchTypes'
import ScriptSearchRow from './ScriptSearchRow'
import type {
  ScriptCatalogScope,
  ScriptOption,
  VirtualScriptWindow,
} from './scriptSearchModel'

interface ScriptSearchResultsPanelProps {
  activeScriptId: string | null
  catalogScope: ScriptCatalogScope
  compileStatusById: Record<string, ScriptCompileStatus | null>
  compileStatusError: string | null
  compileStatusLoading: boolean
  showDiagnostics: boolean
  importingScriptId: string | null
  importError: string | null
  isLoadingScripts: boolean
  libraryGroupByScriptId: Map<string, StrategyScoutGroup>
  listRef: Ref<HTMLDivElement>
  onOpenLibrary?: () => void
  onScrollTopChange: (scrollTop: number) => void
  onSelect: (script: ScriptOption) => void
  recentRank: Map<string, number>
  resultLabel: string
  rowHeight: number
  scriptLoadError: string | null
  visibleScripts: ScriptOption[]
  virtualWindow: VirtualScriptWindow
  viewMode: ScriptSelectorViewMode
}

export default function ScriptSearchResultsPanel({
  activeScriptId,
  catalogScope,
  compileStatusById,
  compileStatusError,
  compileStatusLoading,
  showDiagnostics,
  importingScriptId,
  importError,
  isLoadingScripts,
  libraryGroupByScriptId,
  listRef,
  onOpenLibrary,
  onScrollTopChange,
  onSelect,
  recentRank,
  resultLabel,
  rowHeight,
  scriptLoadError,
  visibleScripts,
  virtualWindow,
  viewMode,
}: ScriptSearchResultsPanelProps) {
  const { t } = useI18n()
  const localizedResultLabel =
    resultLabel === 'strategies'
      ? t('scriptSearch.kind.strategies').toLowerCase()
      : resultLabel === 'indicators'
        ? t('scriptSearch.kind.indicators').toLowerCase()
        : resultLabel === 'libraries'
          ? t('scriptSearch.kind.libraries').toLowerCase()
          : t('scriptSearch.scripts')

  return (
    <div className="flex min-h-0 flex-1 flex-col px-5 py-4">
      <div className="mb-2 flex items-center justify-between gap-3 text-xs text-muted-foreground">
        <span>
          {isLoadingScripts
            ? t('scriptSearch.loadingScripts')
            : `${visibleScripts.length} ${localizedResultLabel}${scriptLoadError ? ` (${t('scriptSearch.cached')})` : ''}`}
        </span>
        {showDiagnostics && compileStatusLoading ? <span>{t('scriptSearch.syncingDiagnostics')}</span> : null}
      </div>
      {importError ? (
        <div className="mb-2 rounded-lg border border-[hsl(var(--tv-red)/0.28)] bg-[hsl(var(--tv-red)/0.1)] px-3 py-2 text-xs text-destructive">
          {importError}
        </div>
      ) : null}

      <div className="min-h-0 flex-1 overflow-hidden rounded-[12px] border border-border/70 bg-[hsl(var(--surface-soft)/0.12)]">
        <div
          ref={listRef}
          className="h-full overflow-y-auto"
          onScroll={(event) => onScrollTopChange(event.currentTarget.scrollTop)}
        >
          {visibleScripts.length === 0 ? (
            <ScriptSearchEmptyState
              catalogScope={catalogScope}
              onOpenLibrary={onOpenLibrary}
            />
          ) : (
            <div
              style={{
                paddingTop: virtualWindow.paddingTop,
                paddingBottom: virtualWindow.paddingBottom,
              }}
            >
              {virtualWindow.items.map((script) => {
                const compileSnapshot =
                  showDiagnostics && catalogScope === 'my'
                    ? buildCompileSnapshot(
                        compileStatusById[script.id] ?? null,
                        compileStatusLoading,
                        compileStatusError,
                      )
                    : null
                const libraryGroup =
                  catalogScope === 'library' ? libraryGroupByScriptId.get(script.id) ?? null : null

                return (
                  <ScriptSearchRow
                    key={script.id}
                    activeScriptId={activeScriptId}
                    catalogScope={catalogScope}
                    compileSnapshot={compileSnapshot}
                    isImporting={importingScriptId === script.id}
                    isRecent={
                      catalogScope === 'my' &&
                      script.id !== activeScriptId &&
                      recentRank.has(script.id)
                    }
                    libraryGroup={libraryGroup}
                    onSelect={onSelect}
                    rowHeight={rowHeight}
                    script={script}
                    viewMode={viewMode}
                  />
                )
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

function ScriptSearchEmptyState({
  catalogScope,
  onOpenLibrary,
}: {
  catalogScope: ScriptCatalogScope
  onOpenLibrary?: () => void
}) {
  const { t } = useI18n()

  return (
    <div className="flex h-full min-h-[240px] items-center justify-center px-6 text-center">
      <div>
        <div className="text-sm font-medium text-foreground">{t('scriptSearch.noMatching')}</div>
        <div className="mt-1 text-xs text-muted-foreground">{t('scriptSearch.noMatchingCopy')}</div>
        {catalogScope === 'my' && onOpenLibrary ? (
          <button
            type="button"
            onClick={onOpenLibrary}
            className="mt-4 inline-flex h-9 items-center gap-2 rounded-lg border border-[hsl(var(--primary)/0.24)] bg-[hsl(var(--surface-soft)/0.64)] px-3 text-xs font-semibold text-[hsl(var(--primary)/0.95)] transition hover:bg-[hsl(var(--surface-soft)/0.82)]"
          >
            <FolderInput size={14} />
            {t('scriptSearch.openImportLibrary')}
          </button>
        ) : null}
      </div>
    </div>
  )
}
