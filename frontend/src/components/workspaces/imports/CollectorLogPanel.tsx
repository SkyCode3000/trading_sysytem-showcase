import type { TradingViewCollectorLogEntry, TradingViewCollectorSnapshot } from '../../../lib/api'
import { formatDateTime, normalizeProviderMessage } from './utils'

interface CollectorLogPanelProps {
  collectorSnapshot: TradingViewCollectorSnapshot | null
  collectorLogs: TradingViewCollectorLogEntry[]
}

export default function CollectorLogPanel({
  collectorSnapshot,
  collectorLogs,
}: CollectorLogPanelProps) {
  return (
    <div className="rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.22)] p-4">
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
                <CollectorLogEntryRow key={`${entry.timestamp}-${index}`} entry={entry} />
              ))}
          </div>
        )}
      </div>
    </div>
  )
}

function CollectorLogEntryRow({ entry }: { entry: TradingViewCollectorLogEntry }) {
  return (
    <div className="rounded-[14px] border border-border/60 bg-[hsl(var(--surface-soft)/0.32)] px-3 py-2">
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
  )
}
