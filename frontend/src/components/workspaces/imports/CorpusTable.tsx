import type { Dispatch, MutableRefObject, SetStateAction } from 'react'
import type { TradingViewImportArtifactKind, TradingViewRunSnapshot } from '../../../lib/api'
import {
  IMPORT_ROW_HEIGHT,
  type CorpusView,
  type DebugFocusFilter,
  type HealthFilter,
  type ScriptKindFilter,
  type VisibleCorpusRow,
} from './utils'
import CorpusTableFilters from './CorpusTableFilters'
import CorpusTableHeader from './CorpusTableHeader'
import CorpusTableIgnoredRow from './CorpusTableIgnoredRow'
import CorpusTableImportedRow from './CorpusTableImportedRow'

type VirtualCorpusItem = {
  row: VisibleCorpusRow
  top: number
}

type CorpusTableProps = {
  visibleRows: VisibleCorpusRow[]
  virtualItems: VirtualCorpusItem[]
  collectorActive: boolean
  corpusView: CorpusView
  setCorpusView: Dispatch<SetStateAction<CorpusView>>
  scriptKindFilter: ScriptKindFilter
  setScriptKindFilter: Dispatch<SetStateAction<ScriptKindFilter>>
  healthFilter: HealthFilter
  setHealthFilter: Dispatch<SetStateAction<HealthFilter>>
  focusFilter: DebugFocusFilter
  setFocusFilter: Dispatch<SetStateAction<DebugFocusFilter>>
  query: string
  setQuery: Dispatch<SetStateAction<string>>
  workspaceError: string | null
  listViewportRef: MutableRefObject<HTMLDivElement | null>
  openingId: string | null
  openingArtifactKey: string | null
  queueingIds: Record<string, boolean>
  runSubmittingId: string | null
  runSnapshot: TradingViewRunSnapshot | null
  runSymbol: string
  runTimeframe: string
  onRecheck: (scriptId: string) => void
  onOpenScriptInStudio: (scriptId: string) => void
  onStartTradingViewRun: (scriptId: string) => void
  onOpenImportArtifact: (scriptId: string, kind: TradingViewImportArtifactKind) => void
}

export function CorpusTable({
  visibleRows,
  virtualItems,
  collectorActive,
  corpusView,
  setCorpusView,
  scriptKindFilter,
  setScriptKindFilter,
  healthFilter,
  setHealthFilter,
  focusFilter,
  setFocusFilter,
  query,
  setQuery,
  workspaceError,
  listViewportRef,
  openingId,
  openingArtifactKey,
  queueingIds,
  runSubmittingId,
  runSnapshot,
  runSymbol,
  runTimeframe,
  onRecheck,
  onOpenScriptInStudio,
  onStartTradingViewRun,
  onOpenImportArtifact,
}: CorpusTableProps) {
  const listHeight = Math.max(
    visibleRows.length * IMPORT_ROW_HEIGHT,
    virtualItems.length * IMPORT_ROW_HEIGHT,
  )

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.2)]">
      <CorpusTableFilters
        collectorActive={collectorActive}
        corpusView={corpusView}
        scriptKindFilter={scriptKindFilter}
        focusFilter={focusFilter}
        healthFilter={healthFilter}
        query={query}
        runSnapshot={runSnapshot}
        runSymbol={runSymbol}
        runTimeframe={runTimeframe}
        setCorpusView={setCorpusView}
        setScriptKindFilter={setScriptKindFilter}
        setFocusFilter={setFocusFilter}
        setHealthFilter={setHealthFilter}
        setQuery={setQuery}
        visibleRowsCount={visibleRows.length}
        workspaceError={workspaceError}
      />

      <div
        ref={listViewportRef}
        className="min-h-0 flex-1 overflow-auto px-3 pb-2"
        data-testid="corpus-table-local-scroll"
      >
        <div className="min-w-[2560px]">
          <div className="sticky top-0 z-10 bg-[hsl(var(--surface)/0.96)] pt-2">
            <CorpusTableHeader />
          </div>
          <div className="relative" style={{ height: `${listHeight}px` }}>
            {virtualItems.map(({ row, top }) => (
              <div
                key={row.key}
                className="absolute left-0 right-0"
                style={{ top, height: IMPORT_ROW_HEIGHT }}
              >
                {row.kind === 'imported' ? (
                  <CorpusTableImportedRow
                    row={row}
                    openingId={openingId}
                    openingArtifactKey={openingArtifactKey}
                    queueingIds={queueingIds}
                    runSubmittingId={runSubmittingId}
                    runSnapshot={runSnapshot}
                    onRecheck={onRecheck}
                    onOpenScriptInStudio={onOpenScriptInStudio}
                    onStartTradingViewRun={onStartTradingViewRun}
                    onOpenImportArtifact={onOpenImportArtifact}
                  />
                ) : (
                  <CorpusTableIgnoredRow row={row} />
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
