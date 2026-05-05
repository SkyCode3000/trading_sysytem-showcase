import { ExternalLink, FileJson, Image as ImageIcon, Play, RefreshCw } from 'lucide-react'
import type { TradingViewImportArtifactKind, TradingViewRunSnapshot } from '../../../lib/api'
import Button from '../../ui/Button'
import { ArtifactButton, CheckCell, MetricCell, StepCell } from './CorpusTableCells'
import { DEBUG_TABLE_GRID } from './CorpusTableLayout'
import {
  formatCount,
  formatDateTime,
  formatRuntimeMs,
  formatShortStatus,
  getCpuGpuExactParityDetail,
  getCpuGpuExactParityStatus,
  getCpuGpuFastParityDetail,
  getCpuGpuFastParityStatus,
  getGoldenCpuParityDetail,
  getGoldenCpuParityStatus,
  getImportedDebugNote,
  getLogsParityDetail,
  getLogsParityStatus,
  getPipelineSteps,
  getRowToneClassName,
  getTableParityDetail,
  getTableParityStatus,
  getXlsxParityDetail,
  getXlsxParityStatus,
  statusBadge,
  type VisibleCorpusRow,
} from './utils'

type CorpusTableImportedRowProps = {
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
}

export default function CorpusTableImportedRow({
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
}: CorpusTableImportedRowProps) {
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
          title={`${badge.label} - ${formatShortStatus(item.engine_last_status)} - ${formatShortStatus(item.engine_last_stage)}`}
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
