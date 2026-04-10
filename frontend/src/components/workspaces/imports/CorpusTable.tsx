import type { Dispatch, MutableRefObject, SetStateAction } from 'react'
import { ExternalLink, Play, RefreshCw } from 'lucide-react'
import type { TradingViewRunSnapshot } from '../../../lib/api'
import Button from '../../ui/Button'
import Input from '../../ui/Input'
import {
  IMPORT_ROW_HEIGHT,
  formatDateTime,
  formatDebugCheckLabel,
  formatRuntimeMs,
  formatShortStatus,
  normalizeProviderMessage,
  statusBadge,
  type CorpusView,
  type DebugFocusFilter,
  type HealthFilter,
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
  { value: 'tv-gap', label: 'TV gap' },
  { value: 'perf-gap', label: 'Perf gap' },
  { value: 'cpu-gpu-gap', label: 'CPU/GPU gap' },
  { value: 'ready', label: 'Ready' },
]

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

      <div ref={listViewportRef} className="min-h-0 flex-1 overflow-auto px-3 py-3">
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
                <ImportedRowCard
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
                <IgnoredRowCard row={row} />
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

function ImportedRowCard({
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
  const tvRunBusy =
    runSubmittingId === item.strategy_id ||
    (runSnapshot?.status === 'running' && runSnapshot.strategy_id === item.strategy_id)

  return (
    <div className="rounded-[22px] border border-border/70 bg-[hsl(var(--surface-soft)/0.36)] px-4 py-3 shadow-[inset_0_1px_0_hsl(var(--foreground)/0.03)]">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <div
              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium ${badge.className}`}
            >
              <BadgeIcon size={12} />
              {badge.label}
            </div>
            <div className="rounded-full border border-border/70 px-2.5 py-1 text-[11px] text-muted-foreground">
              {item.strategy_kind}
            </div>
            <div className="rounded-full border border-border/70 px-2.5 py-1 text-[11px] text-muted-foreground">
              {item.author_username ?? 'unknown author'}
            </div>
          </div>

          <div className="mt-2 truncate text-base font-semibold text-foreground">
            {item.strategy_name || item.remote_name}
          </div>
          <div className="truncate text-sm text-muted-foreground">{item.remote_name}</div>
          <div className="mt-1 line-clamp-2 text-sm text-muted-foreground">
            {normalizeProviderMessage(
              item.engine_last_error ??
                item.engine_last_message ??
                item.tv_parity_message ??
                item.description ??
                'No debug notes yet.',
            )}
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="secondary"
            disabled={openingId === item.strategy_id}
            onClick={() => onOpenStrategyInStudio(item.strategy_id)}
          >
            {openingId === item.strategy_id ? <RefreshCw size={14} className="animate-spin" /> : null}
            Open studio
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
            TV run
          </Button>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap gap-2 text-xs">
        <StatusPill label="Engine" value={formatShortStatus(item.engine_last_status)} />
        <StatusPill label="TV" value={formatDebugCheckLabel(item.tv_parity_status)} />
        <StatusPill label="Perf" value={formatDebugCheckLabel(item.performance_status)} />
        <StatusPill label="CPU/GPU" value={formatDebugCheckLabel(item.cpu_gpu_parity_status)} />
        <StatusPill label="CPU" value={formatRuntimeMs(item.cpu_runtime_ms)} />
        <StatusPill label="GPU exact" value={formatRuntimeMs(item.gpu_exact_runtime_ms)} />
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-muted-foreground">
        <span>Updated {formatDateTime(item.metadata_updated_at)}</span>
        <span>Comments {item.stored_comments_count}</span>
        {item.detail_url ? (
          <a
            href={item.detail_url}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 text-foreground transition hover:text-primary"
          >
            Source page
            <ExternalLink size={12} />
          </a>
        ) : null}
        {item.chart_url ? (
          <a
            href={item.chart_url}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 text-foreground transition hover:text-primary"
          >
            Chart
            <ExternalLink size={12} />
          </a>
        ) : null}
      </div>
    </div>
  )
}

function IgnoredRowCard({
  row,
}: {
  row: Extract<VisibleCorpusRow, { kind: 'ignored' }>
}) {
  const item = row.item
  return (
    <div className="rounded-[22px] border border-border/70 bg-[hsl(var(--surface-soft)/0.28)] px-4 py-3">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          <div className="text-sm font-semibold text-foreground">{item.remote_name}</div>
          <div className="mt-1 text-sm text-muted-foreground">{item.reason}</div>
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-2 text-xs text-muted-foreground">
            <span>{item.script_type ?? item.last_feed_script_type ?? 'unknown type'}</span>
            <span>{item.author_username ?? 'unknown author'}</span>
            <span>Seen {item.occurrence_count} times</span>
            <span>Last seen {formatDateTime(item.last_seen_at)}</span>
          </div>
        </div>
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

function StatusPill({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-full border border-border/70 bg-[hsl(var(--surface-soft)/0.45)] px-2.5 py-1 text-muted-foreground">
      <span className="font-semibold text-foreground">{label}</span>
      <span className="ml-1">{value}</span>
    </div>
  )
}
