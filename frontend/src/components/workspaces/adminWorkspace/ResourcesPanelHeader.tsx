import { RefreshCw, Server } from 'lucide-react'
import type { AdminResourceSnapshotResponse } from '../../../lib/apiTypes'
import { cn } from '../../../lib/cn'
import Button from '../../ui/Button'
import { SectionTitle } from './AdminPrimitives'
import { formatDateTime } from './resourcesPanelModel'

type ResourcesPanelHeaderProps = {
  connected: boolean
  liveLabel: string
  loading: boolean
  onRefresh: () => void
  snapshot: AdminResourceSnapshotResponse | null
}

export function ResourcesPanelHeader({
  connected,
  liveLabel,
  loading,
  onRefresh,
  snapshot,
}: ResourcesPanelHeaderProps) {
  return (
    <section className="rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.15)] p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <SectionTitle icon={Server} label="Resources" />
            <span
              className={cn(
                'rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.14em]',
                connected
                  ? 'border-[hsl(var(--tv-green)/0.24)] bg-[hsl(var(--tv-green)/0.08)] text-[hsl(var(--tv-green))]'
                  : 'border-border/60 bg-[hsl(var(--surface-soft)/0.34)] text-muted-foreground',
              )}
            >
              {liveLabel}
            </span>
          </div>
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
            <span>Snapshot {formatDateTime(snapshot?.generated_at)}</span>
            <span>Scan {snapshot?.scan_duration_ms ?? 0} ms</span>
            <span className="break-all">Runtime {snapshot?.runtime_root ?? 'n/a'}</span>
          </div>
        </div>
        <Button variant="secondary" size="sm" onClick={onRefresh} disabled={loading}>
          <RefreshCw size={14} className={loading ? 'animate-spin' : undefined} />
          Refresh
        </Button>
      </div>
    </section>
  )
}
