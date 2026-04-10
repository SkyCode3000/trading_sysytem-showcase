import type { Dispatch, MutableRefObject, SetStateAction } from 'react'
import { ExternalLink, Play, RefreshCw } from 'lucide-react'
import type { TradingViewRunSnapshot } from '../../../lib/api'
import Button from '../../ui/Button'
import Input from '../../ui/Input'
import {
  IMPORT_ROW_HEIGHT,
  formatDateTime,
  formatDebugCheckLabel,
  formatCount,
  formatRuntimeMs,
  formatShortStatus,
  getCpuGpuExactParityDetail,
  getCpuGpuExactParityStatus,
  getCpuGpuFastParityDetail,
  getCpuGpuFastParityStatus,
  getGoldenCpuParityDetail,
  getGoldenCpuParityStatus,
  getImportedDebugNote,
  getPipelineSteps,
  getPipelineToneClassName,
  normalizeDebugCheckStatus,
  statusBadge,
  type CorpusView,
  type DebugFocusFilter,
  type HealthFilter,
  type PipelineStepSummary,
  type VisibleCorpusRow,
} from './utils'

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
  healthFilter: HealthFilter
  setHealthFilter: Dispatch<SetStateAction<HealthFilter>>
  focusFilter: DebugFocusFilter
  setFocusFilter: Dispatch<SetStateAction<DebugFocusFilter>>
  query: string
  setQuery: Dispatch<SetStateAction<string>>
  workspaceError: string | null
  listViewportRef: MutableRefObject<HTMLDivElement | null>
  openingId: string | null
  queueingIds: Record<string, boolean>
  runSubmittingId: string | null
  runSnapshot: TradingViewRunSnapshot | null
  runSymbol: string
  runTimeframe: string
  onRecheck: (strategyId: string) => void
  onOpenStrategyInStudio: (strategyId: string) => void
  onStartTradingViewRun: (strategyId: string) => void
}

const corpusOptions: Array<{ value: CorpusView; label: string }> = [
  { value: 'imported', label: 'Imported' },
  { value: 'ignored', label: 'Ignored' },
  { value: 'all', label: 'All' },
]

const healthOptions: Array<{ value: HealthFilter; label: string }> = [
  { value: 'all', label: 'All health' },
  { value: 'needs-debug', label: 'Needs debug' },
  { value: 'healthy', label: 'Healthy' },
  { value: 'pending', label: 'Pending' },
]

const focusOptions: Array<{ value: DebugFocusFilter; label: string }> = [
  { value: 'all', label: 'All focus' },
  { value: 'parser-gap', label: 'Parser gap' },
  { value: 'ir-gap', label: 'IR gap' },
  { value: 'gpu-exact-gap', label: 'GPU exact gap' },
  { value: 'gpu-fast-gap', label: 'GPU fast gap' },
  { value: 'golden-gap', label: 'Golden/CPU gap' },
  { value: 'cpu-gpu-exact-gap', label: 'CPU/GPU exact gap' },
  { value: 'cpu-fast-gap', label: 'CPU/Fast gap' },
  { value: 'perf-gap', label: 'Perf gap' },
  { value: 'ready', label: 'Ready' },
]

const DEBUG_TABLE_GRID =
  'grid min-w-[2010px] grid-cols-[110px_320px_88px_88px_112px_112px_112px_112px_112px_96px_88px_96px_96px_140px_minmax(260px,1fr)_250px] items-center gap-3'

export function CorpusTable({
  visibleRows,
  virtualItems,
  collectorActive,
  corpusView,
  setCorpusView,
  healthFilter,
  setHealthFilter,
  focusFilter,
  setFocusFilter,
  query,
  setQuery,
  workspaceError,
  listViewportRef,
  openingId,
  queueingIds,
  runSubmittingId,
  runSnapshot,
  runSymbol,
  runTimeframe,
  onRecheck,
  onOpenStrategyInStudio,
  onStartTradingViewRun,
}: CorpusTableProps) {
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-[28px] border border-border/70 bg-[hsl(var(--surface-soft)/0.24)]">
      <div className="border-b border-border/70 px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={corpusView}
            onChange={(event) => setCorpusView(event.target.value as CorpusView)}
            className="rounded-lg border border-border/80 bg-[hsl(var(--surface-soft)/0.58)] px-3 py-2 text-sm text-foreground"
          >
            {corpusOptions.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          <select
            value={healthFilter}
            onChange={(event) => setHealthFilter(event.target.value as HealthFilter)}
            className="rounded-lg border border-border/80 bg-[hsl(var(--surface-soft)/0.58)] px-3 py-2 text-sm text-foreground"
          >
            {healthOptions.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          <select
            value={focusFilter}
            onChange={(event) => setFocusFilter(event.target.value as DebugFocusFilter)}
            className="rounded-lg border border-border/80 bg-[hsl(var(--surface-soft)/0.58)] px-3 py-2 text-sm text-foreground"
          >
            {focusOptions.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            className="min-w-[260px] flex-1"
            placeholder="Search imported scripts, parity notes, author, or errors"
          />
        </div>
        <div className="mt-2 text-xs text-muted-foreground">
          {visibleRows.length} row{visibleRows.length === 1 ? '' : 's'} visible
          {collectorActive ? ' | collector active' : ''}
          {runSnapshot?.strategy_name
            ? ` | TV run ${formatShortStatus(runSnapshot.status)} for ${runSnapshot.strategy_name} on ${runSymbol} ${runTimeframe}`
            : ''}
        </div>
        {workspaceError ? (
          <div className="mt-3 rounded-[18px] border border-[hsl(var(--tv-red)/0.28)] bg-[hsl(var(--tv-red)/0.08)] px-3 py-2 text-sm text-destructive">
            {workspaceError}
          </div>
        ) : null}
      </div>

      <div className="border-b border-border/70 px-3 py-2">
        <div className={`${DEBUG_TABLE_GRID} text-[11px] font-semibold uppercase tracking-[0.2em] text-muted-foreground`}>
          <span>Status</span>
          <span>Script</span>
          <span>Parser</span>
          <span>IR</span>
          <span>GPU exact</span>
          <span>GPU fast</span>
          <span>Golden/CPU</span>
          <span>CPU/GPU exact</span>
          <span>CPU/Fast GPU</span>
          <span>Perf</span>
          <span>CPU</span>
          <span>Exact ms</span>
          <span>Fast ms</span>
          <span>Updated</span>
          <span>Notes</span>
          <span>Actions</span>
        </div>
      </div>

      <div ref={listViewportRef} className="min-h-0 flex-1 overflow-auto px-3 py-2">
        <div className="min-w-[1880px]">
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
                    queueingIds={queueingIds}
                    runSubmittingId={runSubmittingId}
                    runSnapshot={runSnapshot}
                    onRecheck={onRecheck}
                    onOpenStrategyInStudio={onOpenStrategyInStudio}
                    onStartTradingViewRun={onStartTradingViewRun}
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
  queueingIds,
  runSubmittingId,
  runSnapshot,
  onRecheck,
  onOpenStrategyInStudio,
  onStartTradingViewRun,
}: {
  row: Extract<VisibleCorpusRow, { kind: 'imported' }>
  openingId: string | null
  queueingIds: Record<string, boolean>
  runSubmittingId: string | null
  runSnapshot: TradingViewRunSnapshot | null
  onRecheck: (strategyId: string) => void
  onOpenStrategyInStudio: (strategyId: string) => void
  onStartTradingViewRun: (strategyId: string) => void
}) {
  const item = row.item
  const badge = statusBadge(item)
  const BadgeIcon = badge.icon
  const steps = getPipelineSteps(item)
  const note = getImportedDebugNote(item)
  const tvRunBusy =
    runSubmittingId === item.strategy_id ||
    (runSnapshot?.status === 'running' && runSnapshot.strategy_id === item.strategy_id)

  return (
    <div className={`${DEBUG_TABLE_GRID} rounded-[18px] border border-border/70 bg-[hsl(var(--surface-soft)/0.28)] px-3 py-2 shadow-[inset_0_1px_0_hsl(var(--foreground)/0.02)]`}>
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
          {item.strategy_name || item.remote_name}
        </div>
        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-muted-foreground">
          <span>{item.strategy_kind}</span>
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
        <div className="mt-0.5 truncate">v{item.strategy_version}</div>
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
          disabled={openingId === item.strategy_id}
          onClick={() => onOpenStrategyInStudio(item.strategy_id)}
        >
          {openingId === item.strategy_id ? <RefreshCw size={14} className="animate-spin" /> : null}
          Studio
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={Boolean(queueingIds[item.strategy_id])}
          onClick={() => onRecheck(item.strategy_id)}
        >
          {queueingIds[item.strategy_id] ? <RefreshCw size={14} className="animate-spin" /> : <RefreshCw size={14} />}
          Recheck
        </Button>
        <Button
          size="sm"
          variant="primary"
          disabled={tvRunBusy}
          onClick={() => onStartTradingViewRun(item.strategy_id)}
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

function StepCell({ step }: { step: PipelineStepSummary }) {
  return (
    <div
      className={`inline-flex min-w-0 items-center justify-center rounded-full border px-2.5 py-1 text-[11px] font-medium ${getPipelineToneClassName(step.tone)}`}
      title={step.detail ?? step.label}
    >
      <span className="truncate">{step.label}</span>
    </div>
  )
}

function CheckCell({ status, detail }: { status?: string | null; detail?: string | null }) {
  const normalized = normalizeDebugCheckStatus(status)
  const tone =
    normalized === 'pass'
      ? 'pass'
      : normalized === 'fail'
        ? 'fail'
        : normalized === 'pending'
          ? 'pending'
          : normalized === 'warn'
            ? 'warn'
            : 'not_run'

  return (
    <div
      className={`inline-flex min-w-0 items-center justify-center rounded-full border px-2.5 py-1 text-[11px] font-medium ${getPipelineToneClassName(tone)}`}
      title={detail ?? formatDebugCheckLabel(status)}
    >
      <span className="truncate">{formatDebugCheckLabel(status)}</span>
    </div>
  )
}

function MetricCell({ value }: { value: string }) {
  return (
    <div className="truncate text-xs text-muted-foreground" title={value}>
      {value}
    </div>
  )
}
