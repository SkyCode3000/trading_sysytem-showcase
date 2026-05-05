import { RefreshCw } from 'lucide-react'
import type { TradingViewCollectorSnapshot } from '../../../lib/api'
import Button from '../../ui/Button'
import CollectorControls from './CollectorControls'
import CollectorStatusBadges from './CollectorStatusBadges'
import CollectorStatusDetails from './CollectorStatusDetails'
import CollectorStatsStrip from './CollectorStatsStrip'
import type {
  CollectorRunMode,
  CollectorScope,
  CollectorServiceStatus,
  CollectorSortMode,
} from './utils'

interface CollectorStatusCardProps {
  collectorBadgeState: { label: string; className: string }
  collectorServiceBadgeState: { label: string; className: string }
  collectorSnapshot: TradingViewCollectorSnapshot | null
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

export default function CollectorStatusCard({
  collectorBadgeState,
  collectorServiceBadgeState,
  collectorSnapshot,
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
}: CollectorStatusCardProps) {
  const launchedByApp = collectorServiceControlSummary.includes('pid')

  return (
    <div className="rounded-lg border border-border/70 bg-[hsl(var(--surface-soft)/0.22)] p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <CollectorStatusBadges
          collectorBadgeState={collectorBadgeState}
          collectorServiceBadgeState={collectorServiceBadgeState}
          collectorSnapshot={collectorSnapshot}
          collectorServicePinging={collectorServicePinging}
        />

        <CollectorControls
          collectorScope={collectorScope}
          collectorSortMode={collectorSortMode}
          collectorRunMode={collectorRunMode}
          pagesPerFeed={pagesPerFeed}
          setCollectorScope={setCollectorScope}
          setCollectorSortMode={setCollectorSortMode}
          setCollectorRunMode={setCollectorRunMode}
          setPagesPerFeed={setPagesPerFeed}
          collectorServiceStatus={collectorServiceStatus}
          collectorServicePinging={collectorServicePinging}
          collectorServiceCommand={collectorServiceCommand}
          collectorSubmitting={collectorSubmitting}
          launchedByApp={launchedByApp}
          collectorActive={collectorActive}
          collectorCanResume={collectorCanResume}
          onStartCollectorService={onStartCollectorService}
          onPingCollectorService={onPingCollectorService}
          onStopCollectorService={onStopCollectorService}
          onStartCollector={onStartCollector}
          onStopCollector={onStopCollector}
        />
      </div>

      {collectorServiceStatus === 'disconnected' ? (
        <CollectorDisconnectedNotice
          collectorServiceMessage={collectorServiceMessage}
          collectorServicePinging={collectorServicePinging}
          collectorServiceCommand={collectorServiceCommand}
          onStartCollectorService={onStartCollectorService}
        />
      ) : null}

      <CollectorStatusDetails
        collectorSnapshot={collectorSnapshot}
        collectorCurrentAction={collectorCurrentAction}
        collectorServiceSummary={collectorServiceSummary}
        collectorServiceControlSummary={collectorServiceControlSummary}
        collectorServiceStatus={collectorServiceStatus}
        collectorEndpoint={collectorEndpoint}
        launchedByApp={launchedByApp}
      />

      <CollectorStatsStrip snapshot={collectorSnapshot} />
    </div>
  )
}

function CollectorDisconnectedNotice({
  collectorServiceMessage,
  collectorServicePinging,
  collectorServiceCommand,
  onStartCollectorService,
}: {
  collectorServiceMessage: string | null
  collectorServicePinging: boolean
  collectorServiceCommand: 'start' | 'stop' | null
  onStartCollectorService: () => void
}) {
  return (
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
  )
}
