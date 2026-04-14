import type { Dispatch, MutableRefObject, SetStateAction } from 'react'
import { ExternalLink, FileJson, Image as ImageIcon, Play, RefreshCw } from 'lucide-react'
import type { TradingViewImportArtifactKind, TradingViewRunSnapshot } from '../../../lib/api'
import Button from '../../ui/Button'
import {
  IMPORT_ROW_HEIGHT,
  formatDateTime,
  formatCount,
  formatRuntimeMs,
  formatShortStatus,
  getCpuGpuExactParityDetail,
  getCpuGpuExactParityStatus,
  getCpuGpuFastParityDetail,
  getCpuGpuFastParityStatus,
  getGoldenCpuParityDetail,
  getGoldenCpuParityStatus,
  getLogsParityDetail,
  getLogsParityStatus,
  getTableParityDetail,
  getTableParityStatus,
  getXlsxParityDetail,
  getXlsxParityStatus,
  getImportedDebugNote,
  getPipelineSteps,
  getRowToneClassName,
  statusBadge,
  type CorpusView,
  type DebugFocusFilter,
  type HealthFilter,
  type ScriptKindFilter,
  type VisibleCorpusRow,
} from './utils'
import { ArtifactButton, CheckCell, MetricCell, StepCell } from './CorpusTableCells'
import CorpusTableFilters from './CorpusTableFilters'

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

const DEBUG_TABLE_GRID =
  'grid min-w-[2560px] grid-cols-[110px_320px_88px_88px_112px_112px_112px_112px_112px_112px_112px_112px_96px_88px_96px_96px_140px_190px_minmax(240px,1fr)_250px] items-center gap-3'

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
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-[28px] border border-border/70 bg-[hsl(var(--surface-soft)/0.24)]">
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

      <div className="border-b border-border/70 px-3 py-2">
        <div className={`${DEBUG_TABLE_GRID} text-[11px] font-semibold uppercase tracking-[0.2em] text-muted-foreground`}>
          <span>Status</span>
          <span>Script</span>
          <span>Parser</span>
          <span>IR</span>
          <span>GPU exact</span>
          <span>GPU fast</span>
          <span>Golden/CPU</span>
          <span>XLSX/CPU</span>
          <span>Logs/CPU</span>
          <span>Table/CPU</span>
          <span>CPU/GPU exact</span>
          <span>CPU/Fast GPU</span>
          <span>Perf</span>
          <span>CPU</span>
          <span>Exact ms</span>
          <span>Fast ms</span>
          <span>Updated</span>
          <span>Visual</span>
          <span>Notes</span>
          <span>Actions</span>
        </div>
      </div>

      <div ref={listViewportRef} className="min-h-0 flex-1 overflow-auto px-3 py-2">
        <div className="min-w-[2560px]">
          <div
            className="relative"
            style={{ height: `${Math.max(visibleRows.length * IMPORT_ROW_HEIGHT, virtualItems.length * IMPORT_ROW_HEIGHT)}px` }}
          >
            {virtualItems.map(({ row, top }) => (
              <div
                key={row.key}
                className="absolute left-0 right-0"
                style={{ top, height: IMPORT_ROW_HEIGHT }}
              >
                {row.kind === 'imported' ? (
                  <ImportedRow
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
                  <IgnoredRow row={row} />
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}

function ImportedRow({
  row,
  openingId,
  openingArtifactKey,
  queueingIds,
  runSubmittingId,
  runSnapshot,
  onRecheck,
  onOpenScriptInStudio,
  onStartTradingViewRun,
  onOpenImportArtifact,
}: {
  row: Extract<VisibleCorpusRow, { kind: 'imported' }>
  openingId: string | null
  openingArtifactKey: string | null
  queueingIds: Record<string, boolean>
  runSubmittingId: string | null
  runSnapshot: TradingViewRunSnapshot | null
  onRecheck: (scriptId: string) => void
  onOpenScriptInStudio: (scriptId: string) => void
  onStartTradingViewRun: (scriptId: string) => void
  onOpenImportArtifact: (scriptId: string, kind: TradingViewImportArtifactKind) => void
}) {
  const item = row.item
  const badge = statusBadge(item)
  const BadgeIcon = badge.icon
  const steps = getPipelineSteps(item)
  const note = getImportedDebugNote(item)
  const tvRunBusy =
    runSubmittingId === item.script_id ||
    (runSnapshot?.status === 'running' && runSnapshot.script_id === item.script_id)
  const screenshotBusy = openingArtifactKey === `${item.script_id}:screenshot`
  const localScreenshotBusy = openingArtifactKey === `${item.script_id}:local_screenshot`
  const reportBusy = openingArtifactKey === `${item.script_id}:report`
  const tableDataBusy = openingArtifactKey === `${item.script_id}:table_data`
  const localTableDataBusy = openingArtifactKey === `${item.script_id}:local_table_data`
  const rowToneClassName = getRowToneClassName(item)

  return (
    <div className={`${DEBUG_TABLE_GRID} rounded-[18px] border px-3 py-2 shadow-[inset_0_1px_0_hsl(var(--foreground)/0.02)] ${rowToneClassName}`}>
      <div className="min-w-0">
        <div
          className={`inline-flex max-w-full items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium ${badge.className}`}
          title={`${badge.label} • ${formatShortStatus(item.engine_last_status)} • ${formatShortStatus(item.engine_last_stage)}`}
        >
          <BadgeIcon size={12} />
          {badge.label}
        </div>
        <div className="mt-1 truncate text-[11px] text-muted-foreground">
          {formatShortStatus(item.engine_last_stage)}
        </div>
      </div>

      <div className="min-w-0">
        <div className="truncate text-sm font-semibold text-foreground">
          {item.script_name || item.remote_name}
        </div>
        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-muted-foreground">
          <span>{item.script_kind}</span>
          <span>{item.author_username ?? 'unknown author'}</span>
          <span>{formatCount(item.likes_count)} likes</span>
          <span>{formatCount(item.comments_count)} comments</span>
          <span>{formatCount(item.views_count)} views</span>
        </div>
      </div>

      <StepCell step={steps.parser} />
      <StepCell step={steps.ir} />
      <StepCell step={steps.exact} />
      <StepCell step={steps.fast} />
      <CheckCell
        status={getGoldenCpuParityStatus(item)}
        detail={getGoldenCpuParityDetail(item)}
      />
      <CheckCell
        status={getXlsxParityStatus(item)}
        detail={getXlsxParityDetail(item)}
      />
      <CheckCell
        status={getLogsParityStatus(item)}
        detail={getLogsParityDetail(item)}
      />
      <CheckCell
        status={getTableParityStatus(item)}
        detail={getTableParityDetail(item)}
      />
      <CheckCell
        status={getCpuGpuExactParityStatus(item)}
        detail={getCpuGpuExactParityDetail(item)}
      />
      <CheckCell
        status={getCpuGpuFastParityStatus(item)}
        detail={getCpuGpuFastParityDetail(item)}
      />
      <CheckCell
        status={item.performance_status}
        detail={item.performance_message ?? item.performance_summary}
      />
      <MetricCell value={formatRuntimeMs(item.cpu_runtime_ms)} />
      <MetricCell value={formatRuntimeMs(item.gpu_exact_runtime_ms)} />
      <MetricCell value={formatRuntimeMs(item.gpu_fast_runtime_ms)} />

      <div className="min-w-0 text-xs text-muted-foreground">
        <div>{formatDateTime(item.metadata_updated_at)}</div>
        <div className="mt-0.5 truncate">v{item.script_version}</div>
      </div>

      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <ArtifactButton
          label="TV"
          icon={<ImageIcon size={12} />}
          available={Boolean(item.golden_screenshot_artifact_url)}
          busy={screenshotBusy}
          title="Open persisted TradingView screenshot"
          onClick={() => onOpenImportArtifact(item.script_id, 'screenshot')}
        />
        <ArtifactButton
          label="Local"
          icon={<ImageIcon size={12} />}
          available={Boolean(item.local_screenshot_artifact_url)}
          busy={localScreenshotBusy}
          title="Open persisted local screenshot"
          onClick={() => onOpenImportArtifact(item.script_id, 'local_screenshot')}
        />
        <ArtifactButton
          label="JSON"
          icon={<FileJson size={12} />}
          available={Boolean(item.golden_report_artifact_url)}
          busy={reportBusy}
          title="Open persisted TradingView JSON report"
          onClick={() => onOpenImportArtifact(item.script_id, 'report')}
        />
        <ArtifactButton
          label="Table"
          icon={<FileJson size={12} />}
          available={Boolean(item.table_data_artifact_url)}
          busy={tableDataBusy}
          title="Open persisted TradingView table data CSV"
          onClick={() => onOpenImportArtifact(item.script_id, 'table_data')}
        />
        <ArtifactButton
          label="Local table"
          icon={<FileJson size={12} />}
          available={Boolean(item.local_table_data_artifact_url)}
          busy={localTableDataBusy}
          title="Open persisted local table data CSV"
          onClick={() => onOpenImportArtifact(item.script_id, 'local_table_data')}
        />
      </div>

      <div className="min-w-0 text-xs text-muted-foreground" title={note}>
        <div className="truncate text-foreground">
          {item.remote_name}
        </div>
        <div className="mt-0.5 truncate">{note}</div>
      </div>

      <div className="flex flex-wrap items-center justify-end gap-2">
        {item.detail_url ? (
          <a
            href={item.detail_url}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 rounded-lg border border-border/75 px-2.5 py-1.5 text-xs font-medium text-muted-foreground transition hover:border-primary/25 hover:text-foreground"
            title="Open TradingView source page"
          >
            Source
            <ExternalLink size={12} />
          </a>
        ) : null}
        <Button
          size="sm"
          variant="secondary"
          disabled={openingId === item.script_id}
          onClick={() => onOpenScriptInStudio(item.script_id)}
        >
          {openingId === item.script_id ? <RefreshCw size={14} className="animate-spin" /> : null}
          Studio
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={Boolean(queueingIds[item.script_id])}
          onClick={() => onRecheck(item.script_id)}
        >
          {queueingIds[item.script_id] ? <RefreshCw size={14} className="animate-spin" /> : <RefreshCw size={14} />}
          Recheck
        </Button>
        <Button
          size="sm"
          variant="primary"
          disabled={tvRunBusy}
          onClick={() => onStartTradingViewRun(item.script_id)}
        >
          {tvRunBusy ? <RefreshCw size={14} className="animate-spin" /> : <Play size={14} />}
          TV
        </Button>
      </div>
    </div>
  )
}

function IgnoredRow({
  row,
}: {
  row: Extract<VisibleCorpusRow, { kind: 'ignored' }>
}) {
  const item = row.item
  return (
    <div className={`${DEBUG_TABLE_GRID} rounded-[18px] border border-border/70 bg-[hsl(var(--surface-soft)/0.2)] px-3 py-2`}>
      <div className="min-w-0">
        <div className="inline-flex items-center gap-1 rounded-full border border-border/70 bg-[hsl(var(--surface-soft)/0.45)] px-2.5 py-1 text-[11px] font-medium text-muted-foreground">
          Ignored
        </div>
        <div className="mt-1 truncate text-[11px] text-muted-foreground">
          {item.status_code ? `HTTP ${item.status_code}` : 'provider skip'}
        </div>
      </div>

      <div className="min-w-0">
        <div className="truncate text-sm font-semibold text-foreground">{item.remote_name}</div>
        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-muted-foreground">
          <span>{item.script_type ?? item.last_feed_script_type ?? 'unknown type'}</span>
          <span>{item.author_username ?? 'unknown author'}</span>
          <span>{item.occurrence_count} hits</span>
        </div>
      </div>

      <MetricCell value="-" />
      <MetricCell value="-" />
      <MetricCell value="-" />
      <MetricCell value="-" />
      <MetricCell value="-" />
      <MetricCell value="-" />
      <MetricCell value="-" />
      <MetricCell value="-" />
      <MetricCell value="-" />
      <MetricCell value="-" />
      <MetricCell value="-" />

      <div className="min-w-0 text-xs text-muted-foreground">
        <div>{formatDateTime(item.last_seen_at)}</div>
        <div className="mt-0.5 truncate">{item.last_sort ?? 'n/a'}</div>
      </div>

      <MetricCell value="-" />

      <div className="min-w-0 truncate text-xs text-muted-foreground" title={item.reason}>
        {item.reason}
      </div>

      <div className="flex justify-end">
        {item.detail_url ? (
          <a
            href={item.detail_url}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 rounded-lg border border-border/75 px-2.5 py-1.5 text-xs font-medium text-muted-foreground transition hover:border-primary/25 hover:text-foreground"
          >
            Open
            <ExternalLink size={12} />
          </a>
        ) : null}
      </div>
    </div>
  )
}
