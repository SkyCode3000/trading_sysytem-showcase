import type { TradingViewCollectorSnapshot } from '../../../lib/api'
import { CompactStat } from './Shared'
import { formatCount } from './utils'

export default function CollectorStatsStrip({
  snapshot,
}: {
  snapshot: TradingViewCollectorSnapshot | null
}) {
  return (
    <div className="mt-4 flex flex-wrap gap-2">
      <CompactStat label="Cycle" value={String(snapshot?.cycle_index ?? 0)} />
      <CompactStat label="Pages" value={String(snapshot?.pages_scanned ?? 0)} />
      <CompactStat label="Seen" value={formatCount(snapshot?.results_seen)} />
      <CompactStat label="Imported" value={String(snapshot?.imported_count ?? 0)} tone="success" />
      <CompactStat label="Updated" value={String(snapshot?.updated_count ?? 0)} />
      <CompactStat
        label="Verify queued"
        value={String(snapshot?.queued_compile_count ?? 0)}
        tone="warning"
      />
      <CompactStat label="Skipped" value={String(snapshot?.skipped_existing_count ?? 0)} />
      <CompactStat label="Duplicates" value={String(snapshot?.duplicate_count ?? 0)} />
      <CompactStat label="Ignored" value={String(snapshot?.ignored_count ?? 0)} />
      <CompactStat
        label="Failed"
        value={String(snapshot?.failed_import_count ?? 0)}
        tone="danger"
      />
    </div>
  )
}
