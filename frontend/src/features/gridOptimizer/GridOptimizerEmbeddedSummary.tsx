import type { OptimizerRunSummary } from '../../lib/api'
import { Activity, Clock3, Gauge, Plus, Zap } from 'lucide-react'
import Button from '../../components/ui/Button'
import { Panel, PanelContent } from '../../components/ui/Panel'

interface GridOptimizerEmbeddedSummaryProps {
  activeRunSummary: OptimizerRunSummary | null
  activeRunSpeed: number | null
  activeRunQueuePosition: number | null
  activeRunEtaMs: number | null
  computeRunProgressValue: (run: Pick<OptimizerRunSummary, 'progress' | 'processed_configs' | 'total_configs'>) => number | null
  formatPresetCount: (value: number | bigint) => string
  formatSignedMetric: (value: number | null | undefined, digits?: number, suffix?: string) => string
  formatDurationMs: (value: number | null | undefined) => string
  onOpenNewRun: () => void
  onCancelActiveRun: () => void
  error: string | null
  runError: string | null
}

export default function GridOptimizerEmbeddedSummary({
  activeRunSummary,
  activeRunSpeed,
  activeRunQueuePosition,
  activeRunEtaMs,
  computeRunProgressValue,
  formatPresetCount,
  formatSignedMetric,
  formatDurationMs,
  onOpenNewRun,
  onCancelActiveRun,
  error,
  runError,
}: GridOptimizerEmbeddedSummaryProps) {
  const isQueued = activeRunSummary?.status === 'queued'
  const isRunning = activeRunSummary?.status === 'running'
  const isCanceling = activeRunSummary?.status === 'canceling'

  return (
    <>
      <Panel className="overflow-hidden">
        <PanelContent className="flex flex-col gap-4 p-4 md:flex-row md:items-start md:justify-between">
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
              <Gauge size={16} />
              Optimizer Control
            </div>
            <div className="text-xs text-muted-foreground">
              Create a new run in a modal, track queue/runtime status, and inspect completed results.
            </div>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2 md:justify-end">
            <Button
              variant="primary"
              size="sm"
              className="min-h-9 whitespace-nowrap rounded-full px-4"
              onClick={onOpenNewRun}
            >
              <Plus size={16} />
              New run
            </Button>
            {activeRunSummary && (activeRunSummary.status === 'queued' || activeRunSummary.status === 'running') && (
              <Button
                variant="danger"
                size="sm"
                className="min-h-9 whitespace-nowrap rounded-full px-4"
                onClick={onCancelActiveRun}
              >
                Cancel run
              </Button>
            )}
          </div>
        </PanelContent>
      </Panel>

      <Panel className="overflow-hidden">
        <PanelContent className="grid grid-cols-1 gap-3 p-4 md:grid-cols-4">
          <div className="shell-panel-soft rounded-[18px] p-3">
            <div className="text-[11px] uppercase tracking-[0.18em] text-muted-foreground">Selected run</div>
            <div className="mt-2 text-sm font-semibold text-foreground">{activeRunSummary?.name ?? 'No run selected'}</div>
            <div className="mt-1 text-xs text-muted-foreground">{activeRunSummary?.status ?? 'Choose a run from history'}</div>
          </div>
          <div className="shell-panel-soft rounded-[18px] p-3">
            <div className="flex items-center gap-2 text-[11px] uppercase tracking-[0.18em] text-muted-foreground"><Activity size={12} />Progress</div>
            <div className="mt-2 text-sm font-semibold text-foreground">{activeRunSummary ? `${((computeRunProgressValue(activeRunSummary) ?? 0) * 100).toFixed(1)}%` : '--'}</div>
            <div className="mt-1 text-xs text-muted-foreground">{activeRunSummary?.processed_configs != null && activeRunSummary?.total_configs != null ? `${formatPresetCount(activeRunSummary.processed_configs)} / ${formatPresetCount(activeRunSummary.total_configs)} configs` : 'No live metrics yet'}</div>
          </div>
          <div className="shell-panel-soft rounded-[18px] p-3">
            <div className="flex items-center gap-2 text-[11px] uppercase tracking-[0.18em] text-muted-foreground"><Zap size={12} />Speed</div>
            <div className="mt-2 text-sm font-semibold text-foreground">{activeRunSpeed ? `${formatSignedMetric(activeRunSpeed, 1)} configs/s` : '--'}</div>
            <div className="mt-1 text-xs text-muted-foreground">
              {isQueued
                ? `Queue position ${activeRunQueuePosition ?? '--'}`
                : isRunning
                  ? 'Updated from processed configs'
                  : isCanceling
                    ? 'Hidden while cancellation is pending'
                    : 'Select a queued or running run'}
            </div>
          </div>
          <div className="shell-panel-soft rounded-[18px] p-3">
            <div className="flex items-center gap-2 text-[11px] uppercase tracking-[0.18em] text-muted-foreground"><Clock3 size={12} />ETA</div>
            <div className="mt-2 text-sm font-semibold text-foreground">{formatDurationMs(activeRunEtaMs)}</div>
            <div className="mt-1 text-xs text-muted-foreground">
              {isQueued
                ? 'Approximate time until start'
                : isRunning
                  ? 'Approximate time until finish'
                  : isCanceling
                    ? 'Hidden while cancellation is pending'
                    : 'Select a queued or running run'}
            </div>
          </div>
        </PanelContent>
      </Panel>

      {(error || runError) && <div className="rounded-xl border border-[hsl(var(--tv-red)/0.4)] bg-[hsl(var(--tv-red)/0.12)] px-4 py-3 text-sm text-[hsl(var(--tv-red))]">{error ?? runError}</div>}
    </>
  )
}
