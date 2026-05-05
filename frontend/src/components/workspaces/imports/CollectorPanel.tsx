import type { TradingViewCollectorLogEntry, TradingViewCollectorSnapshot } from '../../../lib/api'
import CollectorLogPanel from './CollectorLogPanel'
import CollectorStatusCard from './CollectorStatusCard'
import type {
  CollectorRunMode,
  CollectorScope,
  CollectorServiceStatus,
  CollectorSortMode,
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

export function CollectorPanel(props: CollectorPanelProps) {
  return (
    <div className="grid gap-4 xl:grid-cols-[1.25fr_0.95fr]">
      <CollectorStatusCard
        collectorBadgeState={props.collectorBadgeState}
        collectorServiceBadgeState={props.collectorServiceBadgeState}
        collectorSnapshot={props.collectorSnapshot}
        collectorCurrentAction={props.collectorCurrentAction}
        collectorServiceStatus={props.collectorServiceStatus}
        collectorServiceSummary={props.collectorServiceSummary}
        collectorServiceControlSummary={props.collectorServiceControlSummary}
        collectorServiceMessage={props.collectorServiceMessage}
        collectorServicePinging={props.collectorServicePinging}
        collectorServiceCommand={props.collectorServiceCommand}
        collectorSubmitting={props.collectorSubmitting}
        collectorCanResume={props.collectorCanResume}
        collectorActive={props.collectorActive}
        collectorScope={props.collectorScope}
        collectorSortMode={props.collectorSortMode}
        collectorRunMode={props.collectorRunMode}
        pagesPerFeed={props.pagesPerFeed}
        setCollectorScope={props.setCollectorScope}
        setCollectorSortMode={props.setCollectorSortMode}
        setCollectorRunMode={props.setCollectorRunMode}
        setPagesPerFeed={props.setPagesPerFeed}
        onStartCollectorService={props.onStartCollectorService}
        onPingCollectorService={props.onPingCollectorService}
        onStopCollectorService={props.onStopCollectorService}
        onStartCollector={props.onStartCollector}
        onStopCollector={props.onStopCollector}
        collectorEndpoint={props.collectorEndpoint}
      />
      <CollectorLogPanel
        collectorSnapshot={props.collectorSnapshot}
        collectorLogs={props.collectorLogs}
      />
    </div>
  )
}
