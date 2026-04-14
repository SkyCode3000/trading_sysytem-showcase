import { Activity, ExternalLink, RefreshCw, Square } from 'lucide-react'
import { API_BASE_URL, type TradingViewRunLogEntry, type TradingViewRunSnapshot } from '../../../lib/api'
import Button from '../../ui/Button'
import Input from '../../ui/Input'
import { CompactStat, DetailCard } from './Shared'
import { formatDateTime, formatStageLabel } from './utils'

type DebugRunPanelProps = {
  runSnapshot: TradingViewRunSnapshot | null
  tradingViewRunBadgeState: { label: string; className: string }
  tradingViewRunLogs: TradingViewRunLogEntry[]
  tradingViewRunCurrentAction: string
  runSymbol: string
  runTimeframe: string
  setRunSymbol: (value: string) => void
  setRunTimeframe: (value: string) => void
  runStopping: boolean
  tradingViewRunActive: boolean
  onStopTradingViewRun: () => void
  debugCaptureSummary: string
  debugGoldenSummary: string
  debugRunSummary: string
  tradingViewGoldenScreenshotUrl: string | null
  tradingViewGoldenScreenshotName: string | null
  tradingViewLocalScreenshotUrl: string | null
  tradingViewLocalScreenshotName: string | null
}

export function DebugRunPanel({
  runSnapshot,
  tradingViewRunBadgeState,
  tradingViewRunLogs,
  tradingViewRunCurrentAction,
  runSymbol,
  runTimeframe,
  setRunSymbol,
  setRunTimeframe,
  runStopping,
  tradingViewRunActive,
  onStopTradingViewRun,
  debugCaptureSummary,
  debugGoldenSummary,
  debugRunSummary,
  tradingViewGoldenScreenshotUrl,
  tradingViewGoldenScreenshotName,
  tradingViewLocalScreenshotUrl,
  tradingViewLocalScreenshotName,
}: DebugRunPanelProps) {
  return (
    <div className="grid gap-4 xl:grid-cols-[1.2fr_1fr]">
      <div className="rounded-[24px] border border-border/70 bg-[hsl(var(--surface-soft)/0.28)] p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div
              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium ${tradingViewRunBadgeState.className}`}
            >
              <Activity size={12} />
              {tradingViewRunBadgeState.label}
            </div>
            <div className="rounded-full border border-border/70 bg-[hsl(var(--surface-soft)/0.4)] px-2.5 py-1 text-[11px] text-muted-foreground">
              Stage {formatStageLabel(runSnapshot?.stage ?? 'idle')}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Input
              value={runSymbol}
              onChange={(event) => setRunSymbol(event.target.value)}
              size="sm"
              className="w-[180px]"
              placeholder="BINANCE:SOLUSDT"
            />
            <Input
              value={runTimeframe}
              onChange={(event) => setRunTimeframe(event.target.value)}
              size="sm"
              className="w-[100px]"
              placeholder="1w"
            />
            <Button
              variant="danger"
              size="sm"
              onClick={onStopTradingViewRun}
              disabled={!tradingViewRunActive || runStopping}
            >
              {runStopping ? (
                <RefreshCw size={14} className="animate-spin" />
              ) : (
                <Square size={14} />
              )}
              Stop TV run
            </Button>
          </div>
        </div>

        <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          <DetailCard
            label="Current strategy"
            value={tradingViewRunCurrentAction}
            subtle={!runSnapshot?.script_name}
          />
          <DetailCard
            label="Target"
            value={`${runSnapshot?.symbol ?? runSymbol} @ ${runSnapshot?.timeframe ?? runTimeframe}`}
            subtle={!runSnapshot}
          />
          <DetailCard
            label="Timing"
            value={
              runSnapshot
                ? `started ${formatDateTime(runSnapshot.started_at)} | finished ${formatDateTime(runSnapshot.finished_at)}`
                : 'n/a'
            }
            subtle={!runSnapshot}
          />
          <DetailCard
            label="Last error"
            value={runSnapshot?.last_error ?? 'none'}
            subtle={!runSnapshot?.last_error}
          />
          <DetailCard
            label="Capture"
            value={debugCaptureSummary}
            subtle={!runSnapshot?.golden_screenshot_path && !runSnapshot?.local_screenshot_path}
          />
          <DetailCard
            label="Golden compare"
            value={debugGoldenSummary}
            subtle={!runSnapshot?.report_path && !runSnapshot?.local_report_path}
          />
          <DetailCard label="Run session" value={debugRunSummary} subtle={!runSnapshot?.script_name} />
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          <CompactStat label="Bars" value={runSnapshot?.bars_json_path ? 'ready' : 'pending'} />
          <CompactStat label="Logs" value={runSnapshot?.logs_csv_path ? 'ready' : 'pending'} />
          <CompactStat label="Trades" value={runSnapshot?.trades_xlsx_path ? 'ready' : 'pending'} />
          <CompactStat label="Table" value={runSnapshot?.table_data_csv_path ? 'ready' : 'pending'} />
          <CompactStat label="Local table" value={runSnapshot?.local_table_data_csv_path ? 'ready' : 'pending'} />
          <CompactStat label="Golden" value={runSnapshot?.golden_screenshot_path ? 'ready' : 'pending'} />
          <CompactStat label="Local" value={runSnapshot?.local_screenshot_path ? 'ready' : 'pending'} />
          <CompactStat label="Local report" value={runSnapshot?.local_report_path ? 'ready' : 'pending'} />
          <CompactStat
            label="Exit"
            value={typeof runSnapshot?.exit_code === 'number' ? String(runSnapshot.exit_code) : 'n/a'}
            tone={runSnapshot?.status === 'failed' ? 'danger' : 'default'}
          />
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          {runSnapshot?.artifacts.map((artifact) => (
            <a
              key={artifact.kind}
              href={new URL(artifact.download_url, API_BASE_URL).toString()}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 rounded-lg border border-border/75 px-2.5 py-1.5 text-[11px] font-medium text-muted-foreground transition hover:border-primary/25 hover:text-foreground"
            >
              {artifact.kind}
              <ExternalLink size={12} />
            </a>
          ))}
        </div>

        <div className="mt-4 grid gap-3 xl:grid-cols-2">
          <div className="rounded-[24px] border border-border/70 bg-[hsl(var(--surface-soft)/0.22)] p-3">
            <div className="flex items-center justify-between gap-3">
              <div className="text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
                Golden screenshot
              </div>
              <div className="truncate text-[11px] text-muted-foreground">
                {tradingViewGoldenScreenshotName ?? 'Original TV screenshot pending'}
              </div>
            </div>

            <div className="mt-3 overflow-hidden rounded-[18px] border border-border/60 bg-[hsl(var(--surface)/0.5)]">
              {tradingViewGoldenScreenshotUrl ? (
                <a
                  href={tradingViewGoldenScreenshotUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="block transition hover:opacity-95"
                >
                  <img
                    src={tradingViewGoldenScreenshotUrl}
                    alt="Original TradingView chart screenshot"
                    className="block h-auto max-h-[420px] w-full object-contain"
                  />
                </a>
              ) : (
                <div className="flex h-[220px] items-center justify-center px-6 text-center text-sm text-muted-foreground">
                  The original TradingView screenshot will appear here after capture finishes.
                </div>
              )}
            </div>
          </div>

          <div className="rounded-[24px] border border-border/70 bg-[hsl(var(--surface-soft)/0.22)] p-3">
            <div className="flex items-center justify-between gap-3">
              <div className="text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
                Local screenshot
              </div>
              <div className="truncate text-[11px] text-muted-foreground">
                {tradingViewLocalScreenshotName ?? 'Local render pending'}
              </div>
            </div>

            <div className="mt-3 overflow-hidden rounded-[18px] border border-border/60 bg-[hsl(var(--surface)/0.5)]">
              {tradingViewLocalScreenshotUrl ? (
                <a
                  href={tradingViewLocalScreenshotUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="block transition hover:opacity-95"
                >
                  <img
                    src={tradingViewLocalScreenshotUrl}
                    alt="Local engine chart screenshot"
                    className="block h-auto max-h-[420px] w-full object-contain"
                  />
                </a>
              ) : (
                <div className="flex h-[220px] items-center justify-center px-6 text-center text-sm text-muted-foreground">
                  The local engine screenshot will appear here after the backend replays the same captured bars.
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="rounded-[24px] border border-border/70 bg-[hsl(var(--surface-soft)/0.28)] p-4">
        <div className="flex items-center justify-between gap-3">
          <div className="text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
            Live TV run log
          </div>
          <div className="text-[11px] text-muted-foreground">
            {runSnapshot?.output_dir ?? 'Waiting for the first original-TV run'}
          </div>
        </div>
        <div className="mt-3 h-[210px] overflow-auto rounded-[18px] border border-border/60 bg-[hsl(var(--surface)/0.5)] px-3 py-2">
          {tradingViewRunLogs.length === 0 ? (
            <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
              Runner stdout and stderr will stream here during original-TV capture.
            </div>
          ) : (
            <div className="space-y-2">
              {tradingViewRunLogs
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
                    <div className="mt-1 text-sm text-foreground">{entry.message}</div>
                  </div>
                ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
