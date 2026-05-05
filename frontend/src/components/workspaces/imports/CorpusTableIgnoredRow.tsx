import { ExternalLink } from 'lucide-react'
import { MetricCell } from './CorpusTableCells'
import { DEBUG_TABLE_GRID } from './CorpusTableLayout'
import {
  formatDateTime,
  type VisibleCorpusRow,
} from './utils'

type CorpusTableIgnoredRowProps = {
  row: Extract<VisibleCorpusRow, { kind: 'ignored' }>
}

export default function CorpusTableIgnoredRow({ row }: CorpusTableIgnoredRowProps) {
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
