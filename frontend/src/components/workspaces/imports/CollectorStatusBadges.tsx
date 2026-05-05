import { Activity, RefreshCw } from 'lucide-react'
import type { ReactNode } from 'react'
import type { TradingViewCollectorSnapshot } from '../../../lib/api'
import {
  formatCollectorScope,
  formatCollectorSort,
  formatCollectorVerificationMode,
  formatStageLabel,
} from './utils'

interface CollectorStatusBadgesProps {
  collectorBadgeState: { label: string; className: string }
  collectorServiceBadgeState: { label: string; className: string }
  collectorSnapshot: TradingViewCollectorSnapshot | null
  collectorServicePinging: boolean
}

export default function CollectorStatusBadges({
  collectorBadgeState,
  collectorServiceBadgeState,
  collectorSnapshot,
  collectorServicePinging,
}: CollectorStatusBadgesProps) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div
        className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium ${collectorBadgeState.className}`}
      >
        <Activity size={12} />
        {collectorBadgeState.label}
      </div>
      <CollectorBadge>Phase {formatStageLabel(collectorSnapshot?.current_phase ?? 'idle')}</CollectorBadge>
      <CollectorBadge>
        {collectorSnapshot ? formatCollectorScope(collectorSnapshot) : 'strategies + indicators'}
      </CollectorBadge>
      <CollectorBadge>
        {collectorSnapshot ? formatCollectorSort(collectorSnapshot) : 'recent + default'}
      </CollectorBadge>
      <CollectorBadge>
        {formatCollectorVerificationMode(collectorSnapshot?.config.queue_compile_after_import)}
      </CollectorBadge>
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
  )
}

function CollectorBadge({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-full border border-border/70 bg-[hsl(var(--surface-soft)/0.4)] px-2.5 py-1 text-[11px] text-muted-foreground">
      {children}
    </div>
  )
}
