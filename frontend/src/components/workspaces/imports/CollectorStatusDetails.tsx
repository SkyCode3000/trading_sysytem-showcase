import type { TradingViewCollectorSnapshot } from '../../../lib/api'
import { DetailCard } from './Shared'
import type { CollectorServiceStatus } from './utils'
import {
  formatCollectorMode,
  formatCollectorVerificationMode,
  formatDateTime,
  normalizeProviderMessage,
} from './utils'

interface CollectorStatusDetailsProps {
  collectorSnapshot: TradingViewCollectorSnapshot | null
  collectorCurrentAction: string
  collectorServiceSummary: string
  collectorServiceControlSummary: string
  collectorServiceStatus: CollectorServiceStatus
  collectorEndpoint: string
  launchedByApp: boolean
}

export default function CollectorStatusDetails({
  collectorSnapshot,
  collectorCurrentAction,
  collectorServiceSummary,
  collectorServiceControlSummary,
  collectorServiceStatus,
  collectorEndpoint,
  launchedByApp,
}: CollectorStatusDetailsProps) {
  return (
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
  )
}
