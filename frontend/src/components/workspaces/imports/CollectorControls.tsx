import { Play, RefreshCw, Square } from 'lucide-react'
import Button from '../../ui/Button'
import Input from '../../ui/Input'
import Select from '../../ui/Select'
import type {
  CollectorRunMode,
  CollectorScope,
  CollectorServiceStatus,
  CollectorSortMode,
} from './utils'

interface CollectorControlsProps {
  collectorScope: CollectorScope
  collectorSortMode: CollectorSortMode
  collectorRunMode: CollectorRunMode
  pagesPerFeed: string
  setCollectorScope: (value: CollectorScope) => void
  setCollectorSortMode: (value: CollectorSortMode) => void
  setCollectorRunMode: (value: CollectorRunMode) => void
  setPagesPerFeed: (value: string) => void
  collectorServiceStatus: CollectorServiceStatus
  collectorServicePinging: boolean
  collectorServiceCommand: 'start' | 'stop' | null
  collectorSubmitting: 'start' | 'stop' | null
  launchedByApp: boolean
  collectorActive: boolean
  collectorCanResume: boolean
  onStartCollectorService: () => void
  onPingCollectorService: () => void
  onStopCollectorService: () => void
  onStartCollector: () => void
  onStopCollector: () => void
}

export default function CollectorControls({
  collectorScope,
  collectorSortMode,
  collectorRunMode,
  pagesPerFeed,
  setCollectorScope,
  setCollectorSortMode,
  setCollectorRunMode,
  setPagesPerFeed,
  collectorServiceStatus,
  collectorServicePinging,
  collectorServiceCommand,
  collectorSubmitting,
  launchedByApp,
  collectorActive,
  collectorCanResume,
  onStartCollectorService,
  onPingCollectorService,
  onStopCollectorService,
  onStartCollector,
  onStopCollector,
}: CollectorControlsProps) {
  return (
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
      <CollectorDaemonControls
        collectorServiceStatus={collectorServiceStatus}
        collectorServicePinging={collectorServicePinging}
        collectorServiceCommand={collectorServiceCommand}
        collectorSubmitting={collectorSubmitting}
        launchedByApp={launchedByApp}
        onStartCollectorService={onStartCollectorService}
        onPingCollectorService={onPingCollectorService}
        onStopCollectorService={onStopCollectorService}
      />
      <CollectorRunControls
        collectorActive={collectorActive}
        collectorSubmitting={collectorSubmitting}
        collectorServiceStatus={collectorServiceStatus}
        collectorCanResume={collectorCanResume}
        onStartCollector={onStartCollector}
        onStopCollector={onStopCollector}
      />
    </div>
  )
}

function CollectorDaemonControls({
  collectorServiceStatus,
  collectorServicePinging,
  collectorServiceCommand,
  collectorSubmitting,
  launchedByApp,
  onStartCollectorService,
  onPingCollectorService,
  onStopCollectorService,
}: {
  collectorServiceStatus: CollectorServiceStatus
  collectorServicePinging: boolean
  collectorServiceCommand: 'start' | 'stop' | null
  collectorSubmitting: 'start' | 'stop' | null
  launchedByApp: boolean
  onStartCollectorService: () => void
  onPingCollectorService: () => void
  onStopCollectorService: () => void
}) {
  return (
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
  )
}

function CollectorRunControls({
  collectorActive,
  collectorSubmitting,
  collectorServiceStatus,
  collectorCanResume,
  onStartCollector,
  onStopCollector,
}: {
  collectorActive: boolean
  collectorSubmitting: 'start' | 'stop' | null
  collectorServiceStatus: CollectorServiceStatus
  collectorCanResume: boolean
  onStartCollector: () => void
  onStopCollector: () => void
}) {
  return (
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
  )
}
