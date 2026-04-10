import { Activity, Play, RefreshCw, Square } from 'lucide-react'
import type { TradingViewCollectorLogEntry, TradingViewCollectorSnapshot } from '../../../lib/api'
import Button from '../../ui/Button'
import Input from '../../ui/Input'
import Select from '../../ui/Select'
import { CompactStat, DetailCard } from './Shared'
import type {
  CollectorRunMode,
  CollectorScope,
  CollectorServiceStatus,
  CollectorSortMode,
} from './utils'
import {
  formatCollectorMode,
  formatCollectorScope,
  formatCollectorSort,
  formatCollectorVerificationMode,
  formatCount,
  formatDateTime,
  formatStageLabel,
  normalizeProviderMessage,
} from './utils'

type CollectorPanelProps = {
  collectorBadgeState: { label: string; className: string }
  collectorServiceBadgeState: { label: string; className: string }
  collectorSnapshot: TradingViewCollectorSnapshot | null
  collectorLogs: TradingViewCollectorLogEntry[]
  collectorCurrentAction: string
  collectorServiceStatus: CollectorServiceStatus
  collectorServiceSummary: string
  collectorServiceControlSummary: string
  collectorServiceMessage: string | null
  collectorServicePinging: boolean
  collectorServiceCommand: 'start' | 'stop' | null
  collectorSubmitting: 'start' | 'stop' | null
  collectorCanResume: boolean
  collectorActive: boolean
  collectorScope: CollectorScope
  collectorSortMode: CollectorSortMode
  collectorRunMode: CollectorRunMode
  pagesPerFeed: string
  setCollectorScope: (value: CollectorScope) => void
  setCollectorSortMode: (value: CollectorSortMode) => void
  setCollectorRunMode: (value: CollectorRunMode) => void
  setPagesPerFeed: (value: string) => void
  onStartCollectorService: () => void
  onPingCollectorService: () => void
  onStopCollectorService: () => void
  onStartCollector: () => void
  onStopCollector: () => void
  collectorEndpoint: string
}

export function CollectorPanel({
  collectorBadgeState,
  collectorServiceBadgeState,
  collectorSnapshot,
  collectorLogs,
  collectorCurrentAction,
  collectorServiceStatus,
  collectorServiceSummary,
  collectorServiceControlSummary,
  collectorServiceMessage,
  collectorServicePinging,
  collectorServiceCommand,
  collectorSubmitting,
  collectorCanResume,
  collectorActive,
  collectorScope,
  collectorSortMode,
  collectorRunMode,
  pagesPerFeed,
  setCollectorScope,
  setCollectorSortMode,
  setCollectorRunMode,
  setPagesPerFeed,
  onStartCollectorService,
  onPingCollectorService,
  onStopCollectorService,
  onStartCollector,
  onStopCollector,
  collectorEndpoint,
}: CollectorPanelProps) {
  const launchedByApp = collectorServiceControlSummary.includes('pid')

  return (
    <div className="grid gap-4 xl:grid-cols-[1.25fr_0.95fr]">
      <div className="rounded-[24px] border border-border/70 bg-[hsl(var(--surface-soft)/0.28)] p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div
              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium ${collectorBadgeState.className}`}
            >
              <Activity size={12} />
              {collectorBadgeState.label}
            </div>
            <div className="rounded-full border border-border/70 bg-[hsl(var(--surface-soft)/0.4)] px-2.5 py-1 text-[11px] text-muted-foreground">
              Phase {formatStageLabel(collectorSnapshot?.current_phase ?? 'idle')}
            </div>
            <div className="rounded-full border border-border/70 bg-[hsl(var(--surface-soft)/0.4)] px-2.5 py-1 text-[11px] text-muted-foreground">
              {collectorSnapshot ? formatCollectorScope(collectorSnapshot) : 'strategies + indicators'}
            </div>
            <div className="rounded-full border border-border/70 bg-[hsl(var(--surface-soft)/0.4)] px-2.5 py-1 text-[11px] text-muted-foreground">
              {collectorSnapshot ? formatCollectorSort(collectorSnapshot) : 'recent + default'}
            </div>
            <div className="rounded-full border border-border/70 bg-[hsl(var(--surface-soft)/0.4)] px-2.5 py-1 text-[11px] text-muted-foreground">
              {formatCollectorVerificationMode(collectorSnapshot?.config.queue_compile_after_import)}
            </div>
            <div
              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium ${collectorServiceBadgeState.className}`}
            >
              {collectorServicePinging ? (
                <RefreshCw size={12} className="animate-spin" />
              ) : (
                <Activity size={12} />
              )}
              {collectorServiceBadgeState.label}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Select
              value={collectorScope}
              onChange={(event) => setCollectorScope(event.target.value as CollectorScope)}
              className="min-w-[190px]"
            >
              <option value="everything">All filters</option>
              <option value="all-results">All only</option>
              <option value="strategies">Strategies only</option>
              <option value="indicators">Indicators only</option>
              <option value="libraries">Libraries only</option>
            </Select>
            <Select
              value={collectorSortMode}
              onChange={(event) => setCollectorSortMode(event.target.value as CollectorSortMode)}
              className="min-w-[170px]"
            >
              <option value="both">Recent + Default</option>
              <option value="recent">Recent only</option>
              <option value="default">Default only</option>
            </Select>
            <Input
              value={pagesPerFeed}
              onChange={(event) => setPagesPerFeed(event.target.value)}
              type="number"
              min={1}
              max={50}
              size="sm"
              className="w-[120px]"
              placeholder="Pages/feed"
            />
            <Select
              value={collectorRunMode}
              onChange={(event) => setCollectorRunMode(event.target.value as CollectorRunMode)}
              className="min-w-[150px]"
            >
              <option value="continuous">Continuous</option>
              <option value="single">Single sweep</option>
            </Select>
            <div className="flex flex-wrap items-center gap-2 rounded-full border border-border/60 bg-[hsl(var(--surface-soft)/0.42)] px-2 py-1">
              <span className="px-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
                Daemon
              </span>
              <Button
                variant={collectorServiceStatus === 'disconnected' ? 'primary' : 'secondary'}
                size="sm"
                onClick={() =>
                  collectorServiceStatus === 'disconnected'
                    ? onStartCollectorService()
                    : onPingCollectorService()
                }
                disabled={
                  collectorServicePinging ||
                  collectorServiceCommand !== null ||
                  collectorSubmitting !== null
                }
              >
                <RefreshCw
                  size={14}
                  className={
                    collectorServicePinging || collectorServiceCommand === 'start'
                      ? 'animate-spin'
                      : ''
                  }
                />
                {collectorServiceStatus === 'disconnected' ? 'Launch daemon' : 'Check daemon'}
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={onStopCollectorService}
                disabled={
                  !launchedByApp ||
                  collectorServiceCommand !== null ||
                  collectorServiceStatus === 'disconnected'
                }
              >
                {collectorServiceCommand === 'stop' ? (
                  <RefreshCw size={14} className="animate-spin" />
                ) : (
                  <Square size={14} />
                )}
                Stop launched daemon
              </Button>
            </div>
            <div className="flex flex-wrap items-center gap-2 rounded-full border border-border/60 bg-[hsl(var(--surface-soft)/0.42)] px-2 py-1">
              <span className="px-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
                Collection
              </span>
              <Button
                variant="primary"
                size="sm"
                onClick={onStartCollector}
                disabled={
                  collectorActive ||
                  collectorSubmitting !== null ||
                  collectorServiceStatus === 'disconnected'
                }
              >
                {collectorSubmitting === 'start' ? (
                  <RefreshCw size={14} className="animate-spin" />
                ) : (
                  <Play size={14} />
                )}
                {collectorCanResume ? 'Resume collection' : 'Start collection'}
              </Button>
              <Button
                variant="danger"
                size="sm"
                onClick={onStopCollector}
                disabled={
                  !collectorActive ||
                  collectorSubmitting !== null ||
                  collectorServiceStatus !== 'connected'
                }
              >
                {collectorSubmitting === 'stop' ? (
                  <RefreshCw size={14} className="animate-spin" />
                ) : (
                  <Square size={14} />
                )}
                Pause collection
              </Button>
            </div>
          </div>
        </div>

        {collectorServiceStatus === 'disconnected' ? (
          <div className="mt-4 rounded-[18px] border border-[hsl(var(--tv-red)/0.28)] bg-[hsl(var(--tv-red)/0.08)] px-4 py-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-sm font-semibold text-destructive">
                  Collector daemon is currently unreachable
                </div>
                <div className="mt-1 text-xs leading-5 text-muted-foreground">
                  {collectorServiceMessage}
                </div>
              </div>
              <Button
                variant="primary"
                size="sm"
                onClick={onStartCollectorService}
                disabled={collectorServicePinging || collectorServiceCommand !== null}
              >
                <RefreshCw
                  size={14}
                  className={collectorServiceCommand === 'start' ? 'animate-spin' : ''}
                />
                Launch collector daemon
              </Button>
            </div>
          </div>
        ) : null}

        <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          <DetailCard
            label="Current activity"
            value={collectorCurrentAction}
            subtle={!collectorSnapshot?.current_item_name}
          />
          <DetailCard
            label="Feed"
            value={
              collectorSnapshot
                ? `${collectorSnapshot.current_query ?? 'n/a'} | ${collectorSnapshot.current_script_type ?? 'n/a'} | ${collectorSnapshot.current_sort ?? 'n/a'} | page ${collectorSnapshot.current_page ?? 0}`
                : 'n/a'
            }
            subtle={!collectorSnapshot}
          />
          <DetailCard
            label="Timing"
            value={
              collectorSnapshot
                ? `${formatCollectorMode(
                    collectorSnapshot.config.continuous,
                  )} | ${formatCollectorVerificationMode(
                    collectorSnapshot.config.queue_compile_after_import,
                  )} | started ${formatDateTime(collectorSnapshot.started_at)}`
                : 'n/a'
            }
            subtle={!collectorSnapshot}
          />
          <DetailCard
            label="Collector daemon"
            value={collectorServiceSummary}
            subtle={collectorServiceStatus !== 'connected'}
          />
          <DetailCard
            label="Daemon owner"
            value={collectorServiceControlSummary}
            subtle={!launchedByApp}
          />
          <DetailCard label="Endpoint" value={collectorEndpoint} subtle={false} />
          <DetailCard
            label="Last error"
            value={
              collectorSnapshot?.last_error
                ? normalizeProviderMessage(collectorSnapshot.last_error)
                : 'none'
            }
            subtle={!collectorSnapshot?.last_error}
          />
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          <CompactStat label="Cycle" value={String(collectorSnapshot?.cycle_index ?? 0)} />
          <CompactStat label="Pages" value={String(collectorSnapshot?.pages_scanned ?? 0)} />
          <CompactStat label="Seen" value={formatCount(collectorSnapshot?.results_seen)} />
          <CompactStat
            label="Imported"
            value={String(collectorSnapshot?.imported_count ?? 0)}
            tone="success"
          />
          <CompactStat label="Updated" value={String(collectorSnapshot?.updated_count ?? 0)} />
          <CompactStat
            label="Verify queued"
            value={String(collectorSnapshot?.queued_compile_count ?? 0)}
            tone="warning"
          />
          <CompactStat
            label="Skipped"
            value={String(collectorSnapshot?.skipped_existing_count ?? 0)}
          />
          <CompactStat
            label="Duplicates"
            value={String(collectorSnapshot?.duplicate_count ?? 0)}
          />
          <CompactStat label="Ignored" value={String(collectorSnapshot?.ignored_count ?? 0)} />
          <CompactStat
            label="Failed"
            value={String(collectorSnapshot?.failed_import_count ?? 0)}
            tone="danger"
          />
        </div>
      </div>

      <div className="rounded-[24px] border border-border/70 bg-[hsl(var(--surface-soft)/0.28)] p-4">
        <div className="flex items-center justify-between gap-3">
          <div className="text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
            Live collector log
          </div>
          <div className="text-[11px] text-muted-foreground">
            {collectorSnapshot
              ? `${collectorSnapshot.config.pages_per_feed} pages/feed | ${collectorSnapshot.config.request_delay_ms}ms delay`
              : 'Waiting for the first run'}
          </div>
        </div>
        <div className="mt-3 h-[210px] overflow-auto rounded-[18px] border border-border/60 bg-[hsl(var(--surface)/0.5)] px-3 py-2">
          {collectorLogs.length === 0 ? (
            <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
              Detailed collector progress will stream here once scanning starts.
            </div>
          ) : (
            <div className="space-y-2">
              {collectorLogs
                .slice()
                .reverse()
                .map((entry, index) => (
                  <div
                    key={`${entry.timestamp}-${index}`}
                    className="rounded-[14px] border border-border/60 bg-[hsl(var(--surface-soft)/0.32)] px-3 py-2"
                  >
                    <div className="flex items-center justify-between gap-3 text-[11px]">
                      <span
                        className={
                          entry.level === 'error'
                            ? 'font-semibold text-destructive'
                            : entry.level === 'warning'
                              ? 'font-semibold text-[hsl(var(--tv-amber))]'
                              : 'font-semibold text-[hsl(var(--primary))]'
                        }
                      >
                        {entry.level}
                      </span>
                      <span className="text-muted-foreground">{formatDateTime(entry.timestamp)}</span>
                    </div>
                    <div className="mt-1 text-sm text-foreground">
                      {normalizeProviderMessage(entry.message)}
                    </div>
                  </div>
                ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
