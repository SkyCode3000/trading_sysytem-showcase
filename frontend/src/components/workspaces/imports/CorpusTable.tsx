import { AlertTriangle, ExternalLink, Play, RefreshCw } from 'lucide-react'
import type { RefObject } from 'react'
import type { TradingViewRunSnapshot } from '../../../lib/api'
import Button from '../../ui/Button'
import Input from '../../ui/Input'
import Select from '../../ui/Select'
import {
  formatCount,
  formatDateTime,
  formatShortStatus,
  formatStageLabel,
  normalizeProviderMessage,
  statusBadge,
  type CorpusView,
  type HealthFilter,
  type VisibleCorpusRow,
  IMPORT_ROW_HEIGHT,
  isTradingViewRunActive,
} from './utils'

type CorpusTableProps = {
  visibleRows: VisibleCorpusRow[]
  virtualItems: Array<{ row: VisibleCorpusRow; top: number }>
  collectorActive: boolean
  corpusView: CorpusView
  setCorpusView: (value: CorpusView) => void
  healthFilter: HealthFilter
  setHealthFilter: (value: HealthFilter) => void
  query: string
  setQuery: (value: string) => void
  workspaceError: string | null
  listViewportRef: RefObject<HTMLDivElement | null>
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

export function CorpusTable({
  visibleRows,
  virtualItems,
  collectorActive,
  corpusView,
  setCorpusView,
  healthFilter,
  setHealthFilter,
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
    <section className="shell-panel flex min-h-0 flex-col overflow-hidden rounded-[28px]">
      <div className="flex flex-shrink-0 flex-wrap items-center justify-between gap-3 border-b border-border/70 bg-[linear-gradient(180deg,hsl(var(--surface-soft)/0.34),transparent)] px-4 py-3">
        <div className="grid flex-1 gap-3 lg:grid-cols-[minmax(260px,520px)_190px_190px]">
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search by script, author, stage, error, engine message..."
          />
          <Select value={corpusView} onChange={(event) => setCorpusView(event.target.value as CorpusView)}>
            <option value="imported">Imported only</option>
            <option value="ignored">Ignored by provider</option>
            <option value="all">All corpus items</option>
          </Select>
          <Select
            value={healthFilter}
            onChange={(event) => setHealthFilter(event.target.value as HealthFilter)}
            disabled={corpusView !== 'imported'}
          >
            <option value="all">All states</option>
            <option value="needs-debug">Incorrect only</option>
            <option value="pending">Pending only</option>
            <option value="healthy">Correct only</option>
          </Select>
        </div>

        <div className="rounded-full border border-border/70 bg-[hsl(var(--surface-soft)/0.45)] px-3 py-1.5 text-xs text-muted-foreground">
          {visibleRows.length} shown
        </div>
      </div>

      {workspaceError ? (
        <div className="mx-4 mt-3 rounded-[18px] border border-[hsl(var(--tv-red)/0.3)] bg-[hsl(var(--tv-red)/0.1)] px-4 py-3 text-sm text-destructive">
          {workspaceError}
        </div>
      ) : null}

      <div ref={listViewportRef as RefObject<HTMLDivElement>} className="flex-1 overflow-auto">
        {visibleRows.length === 0 ? (
          <div className="flex min-h-[260px] items-center justify-center px-6 text-center">
            <div>
              <div className="text-lg font-semibold text-foreground">
                {collectorActive
                  ? 'Collector is running and the corpus is still filling up'
                  : corpusView === 'ignored'
                    ? 'No ignored provider items match this view'
                    : corpusView === 'all'
                      ? 'No corpus items match this view'
                      : 'No imported scripts match this view'}
              </div>
              <div className="mt-2 max-w-xl text-sm leading-6 text-muted-foreground">
                {collectorActive
                  ? 'New strategies, indicators, and provider-side skips will appear here while the collector is running.'
                  : corpusView === 'ignored'
                    ? 'This view shows TradingView items that were skipped because the provider returned an ignorable external response such as 404 or 410.'
                    : 'Try another search or state filter, or start the TradingView collector to build a larger debug corpus.'}
              </div>
            </div>
          </div>
        ) : (
          <div className="min-w-[1380px]">
            <div className="sticky top-0 z-10 grid grid-cols-[132px_minmax(0,1.65fr)_minmax(0,1.15fr)_200px_190px_232px] gap-3 border-b border-border/70 bg-[hsl(var(--surface)/0.96)] px-4 py-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground backdrop-blur">
              <div>Status</div>
              <div>Script</div>
              <div>Checks</div>
              <div>Artifacts</div>
              <div>Timeline</div>
              <div className="text-right">Actions</div>
            </div>

            <div className="relative" style={{ height: `${visibleRows.length * IMPORT_ROW_HEIGHT}px` }}>
              {virtualItems.map(({ row, top }) => {
                if (row.kind === 'imported') {
                  const item = row.item
                  const badge = statusBadge(item)
                  const BadgeIcon = badge.icon
                  const isOpening = openingId === item.strategy_id
                  const isQueueing = Boolean(queueingIds[item.strategy_id])
                  const isStartingRun = runSubmittingId === item.strategy_id
                  const isCurrentRunTarget =
                    runSnapshot?.strategy_id === item.strategy_id && isTradingViewRunActive(runSnapshot)
                  const engineSummary =
                    (item.engine_debug_required ? item.engine_last_error : null) ||
                    item.engine_last_message ||
                    'No engine message recorded yet.'
                  const engineDetail =
                    item.engine_debug_required && item.engine_last_error && item.engine_last_message
                      ? item.engine_last_message
                      : `Stage ${formatStageLabel(item.engine_last_stage || item.engine_last_status)}`
                  const runStatusSummary = isCurrentRunTarget
                    ? `${formatShortStatus(runSnapshot?.status)} | ${runSnapshot?.symbol ?? runSymbol} @ ${runSnapshot?.timeframe ?? runTimeframe}`
                    : 'No active TV run'
                  const runStatusDetail = isCurrentRunTarget
                    ? runSnapshot?.last_error || `Stage ${formatStageLabel(runSnapshot?.stage ?? 'idle')}`
                    : 'Launch TV run to compare TradingView output'
                  const artifactSummary = isCurrentRunTarget
                    ? `capture ${runSnapshot?.screenshot_path ? 'ready' : 'pending'} | report ${runSnapshot?.report_path ? 'ready' : 'pending'}`
                    : 'capture n/a | report n/a'
                  const artifactDetail = isCurrentRunTarget
                    ? `bars ${runSnapshot?.bars_json_path ? 'ready' : 'pending'} | logs ${runSnapshot?.logs_csv_path ? 'ready' : 'pending'} | trades ${runSnapshot?.trades_xlsx_path ? 'ready' : 'pending'}`
                    : 'Golden compare not linked yet'

                  return (
                    <article
                      key={row.key}
                      className={`absolute left-0 right-0 grid grid-cols-[132px_minmax(0,1.65fr)_minmax(0,1.15fr)_200px_190px_232px] gap-3 border-b border-border/60 px-4 py-2 text-sm ${
                        item.engine_debug_required
                          ? 'bg-[linear-gradient(90deg,hsl(var(--tv-red)/0.05),transparent_55%)]'
                          : 'bg-transparent'
                      }`}
                      style={{ top: `${top}px`, height: `${IMPORT_ROW_HEIGHT}px` }}
                    >
                      <div className="min-w-0 overflow-hidden">
                        <div
                          className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium ${badge.className}`}
                        >
                          <BadgeIcon size={12} />
                          {badge.label}
                        </div>
                        <div className="mt-1 truncate text-[11px] text-muted-foreground">
                          {formatStageLabel(item.engine_last_stage || item.engine_last_status)}
                        </div>
                      </div>

                      <div className="min-w-0 overflow-hidden">
                        <div className="truncate font-medium text-foreground">{item.remote_name}</div>
                        <div className="mt-1 truncate text-xs text-muted-foreground">
                          {(item.author_username || 'Unknown author') +
                            ' | local v' +
                            item.strategy_version +
                            ' | ' +
                            item.strategy_kind}
                        </div>
                        <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
                          <span>{formatCount(item.likes_count)} likes</span>
                          <span>{formatCount(item.comments_count)} comments</span>
                          <span>{formatCount(item.views_count)} views</span>
                          <span>{item.stored_comments_count} cached</span>
                        </div>
                      </div>

                      <div className="min-w-0 overflow-hidden">
                        <div
                          className={`truncate text-xs font-medium ${
                            item.engine_debug_required && item.engine_last_error
                              ? 'text-destructive'
                              : 'text-foreground'
                          }`}
                          title={engineSummary}
                        >
                          {engineSummary}
                        </div>
                        <div className="mt-1 truncate text-[11px] text-muted-foreground" title={engineDetail}>
                          {engineDetail}
                        </div>
                        <div className="mt-1 truncate text-[11px] text-muted-foreground" title={runStatusSummary}>
                          {runStatusSummary}
                        </div>
                      </div>

                      <div className="min-w-0 overflow-hidden">
                        <div
                          className={`truncate text-xs font-medium ${
                            isCurrentRunTarget && runSnapshot?.last_error
                              ? 'text-destructive'
                              : 'text-foreground'
                          }`}
                          title={artifactSummary}
                        >
                          {artifactSummary}
                        </div>
                        <div className="mt-1 truncate text-[11px] text-muted-foreground" title={artifactDetail}>
                          {artifactDetail}
                        </div>
                        <div className="mt-1 truncate text-[11px] text-muted-foreground" title={runStatusDetail}>
                          {runStatusDetail}
                        </div>
                      </div>

                      <div className="text-[11px] leading-5 text-muted-foreground">
                        <div>Import: {formatDateTime(item.metadata_updated_at)}</div>
                        <div>Source: {formatDateTime(item.source_updated_at || item.source_created_at)}</div>
                        <div>Failure: {formatDateTime(item.engine_last_failure_at)}</div>
                      </div>

                      <div className="flex flex-wrap items-center justify-end gap-2">
                        <Button variant="secondary" size="xs" onClick={() => onRecheck(item.strategy_id)} disabled={isQueueing}>
                          {isQueueing ? <RefreshCw size={12} className="animate-spin" /> : <RefreshCw size={12} />}
                          Recheck
                        </Button>
                        <Button
                          variant="secondary"
                          size="xs"
                          onClick={() => onOpenStrategyInStudio(item.strategy_id)}
                          disabled={isOpening}
                        >
                          {isOpening ? <RefreshCw size={12} className="animate-spin" /> : null}
                          Open
                        </Button>
                        <Button
                          variant="secondary"
                          size="xs"
                          onClick={() => onStartTradingViewRun(item.strategy_id)}
                          disabled={isStartingRun || (isTradingViewRunActive(runSnapshot) && !isCurrentRunTarget)}
                        >
                          {isStartingRun || isCurrentRunTarget ? (
                            <RefreshCw size={12} className="animate-spin" />
                          ) : (
                            <Play size={12} />
                          )}
                          TV run
                        </Button>
                        <a
                          href={item.detail_url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 rounded-lg border border-border/75 px-2.5 py-1.5 text-[11px] font-medium text-muted-foreground transition hover:border-primary/25 hover:text-foreground"
                        >
                          Original
                          <ExternalLink size={12} />
                        </a>
                      </div>
                    </article>
                  )
                }

                const item = row.item
                return (
                  <article
                    key={row.key}
                    className="absolute left-0 right-0 grid grid-cols-[132px_minmax(0,1.65fr)_minmax(0,1.15fr)_200px_190px_232px] gap-3 border-b border-border/60 bg-[linear-gradient(90deg,hsl(var(--tv-amber)/0.06),transparent_55%)] px-4 py-2 text-sm"
                    style={{ top: `${top}px`, height: `${IMPORT_ROW_HEIGHT}px` }}
                  >
                    <div className="min-w-0 overflow-hidden">
                      <div className="inline-flex items-center gap-1 rounded-full border border-[hsl(var(--tv-amber)/0.28)] bg-[hsl(var(--tv-amber)/0.1)] px-2.5 py-1 text-[11px] font-medium text-[hsl(var(--tv-amber))]">
                        <AlertTriangle size={12} />
                        Ignored
                      </div>
                      <div className="mt-1 truncate text-[11px] text-muted-foreground">
                        {item.status_code ? `HTTP ${item.status_code}` : 'Provider skip'}
                      </div>
                    </div>

                    <div className="min-w-0 overflow-hidden">
                      <div className="truncate font-medium text-foreground">{item.remote_name}</div>
                      <div className="mt-1 truncate text-xs text-muted-foreground">
                        {(item.author_username || 'Unknown author') +
                          ' | ' +
                          (item.script_type || 'unknown') +
                          ' | ignored x' +
                          item.occurrence_count}
                      </div>
                      <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
                        <span>{item.last_feed_script_type || 'n/a'} feed</span>
                        <span>{item.last_sort || 'n/a'} sort</span>
                        <span>page {item.last_page ?? 0}</span>
                      </div>
                    </div>

                    <div className="min-w-0 overflow-hidden">
                      <div
                        className="truncate text-xs font-medium text-[hsl(var(--tv-amber))]"
                        title={normalizeProviderMessage(item.reason)}
                      >
                        {normalizeProviderMessage(item.reason)}
                      </div>
                      <div className="mt-1 truncate text-[11px] text-muted-foreground">
                        Provider skip | no engine check queued
                      </div>
                    </div>

                    <div className="min-w-0 overflow-hidden">
                      <div className="truncate text-xs font-medium text-foreground">
                        capture n/a | report n/a
                      </div>
                      <div className="mt-1 truncate text-[11px] text-muted-foreground">
                        Ignored provider item has no debug artifacts
                      </div>
                    </div>

                    <div className="text-[11px] leading-5 text-muted-foreground">
                      <div>First: {formatDateTime(item.first_seen_at)}</div>
                      <div>Last: {formatDateTime(item.last_seen_at)}</div>
                      <div>Session: {item.last_session_id ?? 'n/a'}</div>
                    </div>

                    <div className="flex flex-wrap items-center justify-end gap-2">
                      <a
                        href={item.detail_url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 rounded-lg border border-border/75 px-2.5 py-1.5 text-[11px] font-medium text-muted-foreground transition hover:border-primary/25 hover:text-foreground"
                      >
                        Original
                        <ExternalLink size={12} />
                      </a>
                    </div>
                  </article>
                )
              })}
            </div>
          </div>
        )}
      </div>
    </section>
  )
}
